"""Identity: Argon2id passwords, TOTP (RFC 6238), recovery codes, sessions, secret box, audit hash-chain."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import threading
import uuid
from typing import List, Optional

import pyotp
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, VerifyMismatchError

try:  # argon2-cffi >= 21.2
    from argon2.exceptions import InvalidHashError
except ImportError:  # Ubuntu 24.04 ships 21.1
    from argon2.exceptions import InvalidHash as InvalidHashError
from cryptography.fernet import Fernet, InvalidToken

from . import timeutil
from .db import DB
from .rbac import MFA_REQUIRED_ROLES, ROLES

# Argon2id (RFC 9106 second recommended option: m=64 MiB, t=3, p=4 -> p=1 to respect the appliance CPU budget)
PH = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=1, hash_len=32, salt_len=16)
_DUMMY_HASH = PH.hash(secrets.token_hex(16))
# Each Argon2 op allocates 64 MiB outside the GIL. Bound concurrency so N parallel logins cannot OOM the API
# (security review #1). Excess callers wait briefly, then get 503 instead of exhausting memory.
_KDF_SLOTS = threading.BoundedSemaphore(int(os.environ.get("FWC_KDF_CONCURRENCY", "1")))


class KdfBusy(Exception):
    pass


def _kdf(fn, *a):
    if not _KDF_SLOTS.acquire(timeout=10):
        raise KdfBusy()
    try:
        return fn(*a)
    finally:
        _KDF_SLOTS.release()

COMMON_PASSWORDS = {
    "password", "password1", "password123", "123456789012", "qwertyuiop12", "administrator", "admin123456",
    "firewall1234", "senha1234567", "mudar123456", "trocar123456", "123456123456", "letmein12345",
    "welcome12345", "changeme1234", "iloveyou1234", "abc123456789", "000000000000", "111111111111",
    "qwerty123456", "passw0rd1234", "p@ssw0rd1234", "admin@123456", "root12345678",
}


class AuthError(Exception):
    def __init__(self, code, msg, status=401):
        super().__init__(msg)
        self.code, self.status = code, status


def check_password_policy(pw: str, username: str = "") -> List[str]:
    """NIST SP 800-63B §3.1.1.2: length >= 12 (product choice; NIST min 8/15), max 128, blocklist, no composition rules."""
    errs = []
    if len(pw) < 12:
        errs.append("mínimo de 12 caracteres")
    if len(pw) > 128:
        errs.append("máximo de 128 caracteres")
    low = pw.lower()
    if low in COMMON_PASSWORDS or len(set(pw)) < 4:
        errs.append("senha comum/previsível")
    if username and len(username) >= 3 and username.lower() in low:
        errs.append("não pode conter o nome de usuário")
    return errs


def hash_password(pw: str) -> str:
    return _kdf(PH.hash, pw)


def verify_password(h: Optional[str], pw: str) -> bool:
    try:
        return _kdf(PH.verify, h or _DUMMY_HASH, pw) and h is not None
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def recovery_hash(key: bytes, code: str) -> str:
    """Recovery codes are 64-bit random secrets: a keyed HMAC (pepper in secret.key) is sufficient and avoids
    running up to 10 Argon2 ops per attempt (review #1)."""
    return "hmac-sha256$" + hmac.new(key, code.strip().lower().encode(), hashlib.sha256).hexdigest()


def sha256(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


class SecretBox:
    """Encrypts secrets at rest (TOTP seeds, webhook secrets). Key file 0600, never in DB/Git/logs."""

    def __init__(self, key_path: str):
        if not os.path.exists(key_path):
            os.makedirs(os.path.dirname(key_path) or ".", mode=0o750, exist_ok=True)
            fd = os.open(key_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(Fernet.generate_key())
        with open(key_path, "rb") as f:
            raw = f.read().strip()
        self.f = Fernet(raw)
        self.pepper = hashlib.sha256(b"fwc-recovery-pepper|" + raw).digest()

    def seal(self, s: str) -> bytes:
        return self.f.encrypt(s.encode())

    def open(self, b: bytes) -> str:
        try:
            return self.f.decrypt(b).decode()
        except InvalidToken as e:
            raise AuthError("SECRET_UNREADABLE", "secret key mismatch", 500) from e


class Audit:
    GENESIS = "0" * 64
    SENSITIVE = ("password", "secret", "totp", "token", "key", "code", "psk", "cookie")

    def __init__(self, db: DB):
        self.db = db

    @classmethod
    def scrub(cls, obj):
        if isinstance(obj, dict):
            return {k: ("<REDACTED>" if any(s in k.lower() for s in cls.SENSITIVE) else cls.scrub(v)) for k, v in obj.items()}
        if isinstance(obj, list):
            return [cls.scrub(x) for x in obj]
        return obj

    def write(self, actor, action, result, target=None, before=None, after=None, reason=None, source_ip=None,
              session=None, approver=None, conn=None, proxy_ip=None):
        net = None
        try:
            from .api.core import REQUEST_NET
            net = REQUEST_NET.get()
        except ImportError:
            pass
        if net and source_ip is None:          # D-04: eventos sem IP explícito herdam o IP real da requisição
            source_ip = net[0]
        if net and proxy_ip is None and source_ip == net[0]:
            proxy_ip = net[1]

        def _do(c):
            prev = c.execute("SELECT hash FROM audit ORDER BY id DESC LIMIT 1").fetchone()
            prev_hash = prev[0] if prev else self.GENESIS
            rec = {"ts": timeutil.iso(), "actor": actor, "source_ip": source_ip, "session": session, "action": action,
                   "target": target,
                   "before": json.dumps(self.scrub(before), sort_keys=True, default=str) if before is not None else None,
                   "after": json.dumps(self.scrub(after), sort_keys=True, default=str) if after is not None else None,
                   "result": result, "reason": reason, "approver": approver}
            if proxy_ip:                       # só entra no hash quando presente: registros antigos continuam verificando
                rec["proxy_ip"] = proxy_ip
            h = sha256(prev_hash + json.dumps(rec, sort_keys=True))
            c.execute("INSERT INTO audit (ts,actor,source_ip,session,action,target,before,after,result,reason,approver,proxy_ip,"
                      "prev_hash,hash) VALUES (:ts,:actor,:source_ip,:session,:action,:target,:before,:after,:result,"
                      ":reason,:approver,:proxy_ip,:p,:h)", {"proxy_ip": None, **rec, "p": prev_hash, "h": h})
        if conn is not None:
            _do(conn)
        else:
            with self.db.tx() as c:
                _do(c)

    def verify_incremental(self) -> dict:
        """Verify only rows appended since the last verified checkpoint (kv table)."""
        c = self.db.conn()
        cp = c.execute("SELECT v FROM kv WHERE k='audit_checkpoint'").fetchone()
        last_id, prev = (json.loads(cp[0]) if cp else (0, self.GENESIS))
        n = 0
        for r in c.execute("SELECT * FROM audit WHERE id > ? ORDER BY id LIMIT 5000", (last_id,)):
            rec = {k: r[k] for k in ("ts", "actor", "source_ip", "session", "action", "target", "before", "after",
                                     "result", "reason", "approver")}
            if "proxy_ip" in r.keys() and r["proxy_ip"]:
                rec["proxy_ip"] = r["proxy_ip"]
            if r["prev_hash"] != prev or sha256(prev + json.dumps(rec, sort_keys=True)) != r["hash"]:
                return {"ok": False, "broken_at": r["id"], "checked": n}
            last_id, prev, n = r["id"], r["hash"], n + 1
        c.execute("INSERT INTO kv (k, v) VALUES ('audit_checkpoint', ?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",
                  (json.dumps([last_id, prev]),))
        return {"ok": True, "checked": n, "head": prev, "incremental": True}

    def verify(self) -> dict:
        """Recompute the hash chain. Tamper EVIDENCE only (a DB owner can rewrite the whole chain)."""
        prev, n = self.GENESIS, 0
        for r in self.db.conn().execute("SELECT * FROM audit ORDER BY id"):
            rec = {k: r[k] for k in ("ts", "actor", "source_ip", "session", "action", "target", "before", "after",
                                     "result", "reason", "approver")}
            if "proxy_ip" in r.keys() and r["proxy_ip"]:
                rec["proxy_ip"] = r["proxy_ip"]
            if r["prev_hash"] != prev or sha256(prev + json.dumps(rec, sort_keys=True)) != r["hash"]:
                return {"ok": False, "broken_at": r["id"], "checked": n}
            prev, n = r["hash"], n + 1
        return {"ok": True, "checked": n, "head": prev}


class Identity:
    def __init__(self, db: DB, box: SecretBox, audit: Audit, idle_s=1800, abs_s=43200):
        self.db, self.box, self.audit, self.idle_s, self.abs_s = db, box, audit, idle_s, abs_s

    # ---------------- users
    def roles(self, uid) -> List[str]:
        return [r[0] for r in self.db.conn().execute("SELECT role FROM user_roles WHERE user_id=?", (uid,))]

    def get_user(self, uid):
        return self.db.conn().execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()

    def create_user(self, username, password, roles, display_name="", must_change=True, actor="system",
                    break_glass=False, enforce_policy=True):
        if enforce_policy:
            errs = check_password_policy(password, username)
            if errs:
                raise AuthError("WEAK_PASSWORD", "; ".join(errs), 422)
        bad = [r for r in roles if r not in ROLES]
        if bad or not roles:
            raise AuthError("INVALID_ROLE", f"papéis inválidos: {bad or 'nenhum'}", 422)
        uid, ts = str(uuid.uuid4()), timeutil.iso()
        with self.db.tx() as c:
            c.execute("INSERT INTO users (id,username,display_name,password_hash,must_change_password,is_break_glass,"
                      "password_changed_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
                      (uid, username, display_name, hash_password(password), int(must_change), int(break_glass), ts, ts, ts))
            c.executemany("INSERT INTO user_roles VALUES (?,?)", [(uid, r) for r in sorted(set(roles))])
            self.audit.write(actor, "user.create", "SUCCESS", target=username, after={"roles": roles}, conn=c)
        return uid

    def bootstrap_admin(self) -> Optional[str]:
        """Fresh install only: one-time random password, printed once, only the hash is stored."""
        if self.db.conn().execute("SELECT count(*) FROM users").fetchone()[0]:
            return None
        pw = secrets.token_urlsafe(18)
        self.create_user("admin", pw, ["SUPER_ADMIN"], "Bootstrap admin", must_change=True, actor="bootstrap",
                         break_glass=True, enforce_policy=False)
        return pw

    def set_password(self, uid, new_pw, actor, keep_session_hash=None, source_ip=None):
        u = self.get_user(uid)
        errs = check_password_policy(new_pw, u["username"])
        if errs:
            raise AuthError("WEAK_PASSWORD", "; ".join(errs), 422)
        if verify_password(u["password_hash"], new_pw):
            raise AuthError("PASSWORD_REUSE", "a nova senha deve ser diferente da atual", 422)
        ts = timeutil.iso()
        with self.db.tx() as c:
            c.execute("UPDATE users SET password_hash=?, must_change_password=0, password_changed_at=?, updated_at=? "
                      "WHERE id=?", (hash_password(new_pw), ts, ts, uid))
            # invalidate every other session (bootstrap session included)
            c.execute("UPDATE sessions SET revoked=1 WHERE user_id=? AND id_hash IS NOT ?", (uid, keep_session_hash))
            self.audit.write(actor, "user.password.change", "SUCCESS", target=u["username"], source_ip=source_ip, conn=c)

    # ---------------- login
    def _fail(self, u):
        """Atomic increment (review #13) + exponential temporary lock."""
        row = self.db.conn().execute("UPDATE users SET failed_logins = failed_logins + 1 WHERE id=? RETURNING failed_logins",
                                     (u["id"],)).fetchone()
        fails = row[0]
        if fails >= 5:
            self.db.conn().execute("UPDATE users SET locked_until=? WHERE id=?",
                                   (timeutil.later(min(900, 30 * 2 ** (fails - 5))), u["id"]))

    def login(self, username, password, totp_code=None, recovery_code=None, source_ip=None, user_agent=None):
        c = self.db.conn()
        u = c.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
        actor = u["username"] if u else "<desconhecido>"   # never store what was typed (could be a password)
        locked = bool(u and u["locked_until"] and timeutil.parse(u["locked_until"]) > timeutil.now())
        ok = verify_password(u["password_hash"] if u else None, password)  # always run the KDF (uniform timing)
        if locked:  # same answer whatever the password: no oracle during lockout (review #4)
            self.audit.write(actor, "auth.login", "FAILURE", reason="locked", source_ip=source_ip)
            raise AuthError("LOCKED", "conta temporariamente bloqueada", 423)
        if not u or not ok:
            if u:
                self._fail(u)
            self.audit.write(actor, "auth.login", "FAILURE", reason="invalid credentials", source_ip=source_ip)
            raise AuthError("INVALID_CREDENTIALS", "usuário ou senha inválidos")
        if u["disabled"] or (u["expires_at"] and _expired(u["expires_at"])):
            self.audit.write(actor, "auth.login", "FAILURE", reason="disabled/expired", source_ip=source_ip)
            raise AuthError("DISABLED", "conta desabilitada ou expirada", 403)
        mfa_ok = False
        if u["totp_enabled"]:
            if totp_code:
                mfa_ok = self._check_totp(u, totp_code)
            elif recovery_code:
                mfa_ok = self._use_recovery(u, recovery_code)
            if not mfa_ok:
                if totp_code or recovery_code:
                    self._fail(u)               # MFA guesses count toward lockout (review #4)
                self.audit.write(actor, "auth.login", "FAILURE",
                                 reason="mfa required" if not (totp_code or recovery_code) else "invalid mfa", source_ip=source_ip)
                raise AuthError("MFA_REQUIRED" if not (totp_code or recovery_code) else "INVALID_MFA",
                                "código MFA necessário" if not (totp_code or recovery_code) else "código MFA inválido")
        c.execute("UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=?", (u["id"],))
        token = secrets.token_urlsafe(32)   # new random session id on every login (rotation)
        csrf = secrets.token_urlsafe(24)
        ts = timeutil.iso()
        c.execute("INSERT INTO sessions (id_hash,user_id,csrf,created_at,last_seen,expires_at,source_ip,user_agent,mfa_ok,revoked) "
                  "VALUES (?,?,?,?,?,?,?,?,?,0)",
                  (sha256(token), u["id"], csrf, ts, ts, timeutil.later(self.abs_s), source_ip, (user_agent or "")[:200],
                   int(mfa_ok)))
        self.audit.write(actor, "auth.login", "SUCCESS", source_ip=source_ip, session=sha256(token)[:12])
        return token, csrf, self.session_info(u, mfa_ok)

    def session_info(self, u, mfa_ok):
        roles = self.roles(u["id"])
        need_mfa = bool(set(roles) & MFA_REQUIRED_ROLES)
        return {"user_id": u["id"], "username": u["username"], "display_name": u["display_name"], "roles": roles,
                "must_change_password": bool(u["must_change_password"]),
                "mfa_enrolled": bool(u["totp_enabled"]),
                "mfa_enroll_required": need_mfa and not u["totp_enabled"]}

    def resolve(self, token):
        if not token:
            return None
        h = sha256(token)
        c = self.db.conn()
        s = c.execute("SELECT * FROM sessions WHERE id_hash=? AND revoked=0", (h,)).fetchone()
        if not s:
            return None
        now = timeutil.now()
        if timeutil.parse(s["expires_at"]) < now or (now - timeutil.parse(s["last_seen"])).total_seconds() > self.idle_s:
            c.execute("UPDATE sessions SET revoked=1 WHERE id_hash=?", (h,))
            return None
        u = self.get_user(s["user_id"])
        if not u or u["disabled"] or (u["expires_at"] and _expired(u["expires_at"])):
            c.execute("UPDATE sessions SET revoked=1 WHERE id_hash=?", (h,))
            return None
        c.execute("UPDATE sessions SET last_seen=? WHERE id_hash=?", (timeutil.iso(), h))
        return {"session_hash": h, "csrf": s["csrf"], "user": u, "roles": self.roles(u["id"]), "mfa_ok": bool(s["mfa_ok"])}

    def logout(self, token, actor):
        self.db.conn().execute("UPDATE sessions SET revoked=1 WHERE id_hash=?", (sha256(token),))
        self.audit.write(actor, "auth.logout", "SUCCESS")

    # ---------------- TOTP (RFC 6238)
    def totp_begin(self, uid):
        u = self.get_user(uid)
        if u["totp_enabled"]:
            raise AuthError("MFA_ALREADY", "MFA já configurado", 409)
        secret = pyotp.random_base32(32)
        self.db.conn().execute("UPDATE users SET totp_secret_enc=? WHERE id=?", (self.box.seal(secret), uid))
        uri = pyotp.TOTP(secret).provisioning_uri(name=u["username"], issuer_name="FIREWALL CONTROL")
        return {"secret": secret, "otpauth_uri": uri}  # shown ONCE during enrollment

    def totp_confirm(self, uid, code, actor, session_hash=None):
        u = self.get_user(uid)
        if not u["totp_secret_enc"] or not self._check_totp(u, code, allow_disabled=True):
            raise AuthError("INVALID_MFA", "código inválido", 422)
        codes = [secrets.token_hex(8) for _ in range(10)]   # 64-bit one-time codes
        with self.db.tx() as c:
            c.execute("UPDATE users SET totp_enabled=1 WHERE id=?", (uid,))
            c.execute("DELETE FROM recovery_codes WHERE user_id=?", (uid,))
            c.executemany("INSERT INTO recovery_codes (user_id, code_hash) VALUES (?,?)",
                          [(uid, recovery_hash(self.box.pepper, x)) for x in codes])
            c.execute("UPDATE sessions SET mfa_ok=1 WHERE id_hash=? AND user_id=?", (session_hash, uid))
            self.audit.write(actor, "user.mfa.enroll", "SUCCESS", target=u["username"], conn=c)
        return codes  # shown ONCE; only hashes are stored

    def _check_totp(self, u, code, allow_disabled=False):
        if not u["totp_secret_enc"] or not (u["totp_enabled"] or allow_disabled):
            return False
        code = str(code).strip()
        if not code.isdigit() or len(code) != 6:
            return False
        totp = pyotp.TOTP(self.box.open(u["totp_secret_enc"]))
        now_counter = int(timeutil.now().timestamp()) // 30
        for delta in (-1, 0, 1):
            ctr = now_counter + delta
            if ctr <= u["totp_last_counter"]:
                continue  # replay protection
            if hmac.compare_digest(totp.at(ctr * 30), code):
                n = self.db.conn().execute("UPDATE users SET totp_last_counter=? WHERE id=? AND totp_last_counter < ?",
                                           (ctr, u["id"], ctr)).rowcount
                return n == 1   # a parallel login already consumed this step -> reject (atomic)
        return False

    def _use_recovery(self, u, code):
        want = recovery_hash(self.box.pepper, code[:64])
        n = self.db.conn().execute("UPDATE recovery_codes SET used_at=? WHERE user_id=? AND code_hash=? AND used_at IS NULL",
                                   (timeutil.iso(), u["id"], want)).rowcount
        if n == 1:
            self.audit.write(u["username"], "user.mfa.recovery_code_used", "SUCCESS")
        return n == 1


def _expired(ts: str) -> bool:
    try:
        return timeutil.parse_any(ts) < timeutil.now()
    except ValueError:
        return True   # unparseable expiry = treat as expired (fail closed), never 500
