"""fw-control-ldap-helper — único componente com rede para o AD (TCP só para o DC, imposto pelo systemd: IPAddressAllow).

Roda como root SEM capabilities (CapabilityBoundingSet vazio) só para ler/gravar /etc/mooo-vpn/svc-vpn-ldap.senha (600 root).
Operações enumeradas (JSON por linha, AF_UNIX, peer fw-control):
  {"op":"status"}                          -> consulta membros de GG_VPN_Usuarios com a configuração atual
  {"op":"test"}                             -> idem + tempo, validade do certificado do DC
  {"op":"set_password","password":"..."}    -> testa o bind com a senha NOVA; só grava (tmp+rename, 600) se o bind passar
  {"op":"get_config"} / {"op":"set_config","config":{...}} -> campos NÃO secretos em /etc/fw-control/vpn-ad/ldap.json
A senha nunca é registrada, devolvida, passada por argv ou ambiente: vai ao ldapsearch só por `-y <arquivo 0600>`.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import socket
import ssl
import struct
import subprocess
import sys
import tempfile
import time
from typing import Dict, Optional, Tuple

PASS_FILE = "/etc/mooo-vpn/svc-vpn-ldap.senha"
CA_FILE = "/etc/openvpn/server/ad-ca.crt"
CONFIG_FILE = "/etc/fw-control/vpn-ad/ldap.json"
DEFAULTS = {"server": "ldaps://dc01-inframais.ad.grupoinframais.com.br:636", "base": "DC=ad,DC=grupoinframais,DC=com,DC=br",
            "group_dn": "CN=GG_VPN_Usuarios,OU=Grupos,DC=ad,DC=grupoinframais,DC=com,DC=br", "bind_user": "svc.vpn.ldap@grupoinframais.com.br"}
SERVER_RE = re.compile(r"^ldaps://[A-Za-z0-9.-]{1,253}(:\d{1,5})?$")
DN_RE = re.compile(r"^(?:[A-Za-z]{1,10}=[^,=\\\"<>;+#\x00-\x1f]{1,128})(?:,[A-Za-z]{1,10}=[^,=\\\"<>;+#\x00-\x1f]{1,128}){0,15}$")
UPN_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}@[A-Za-z0-9.-]{1,190}$")
CODES = {"52e": "credencial inválida", "775": "conta bloqueada", "533": "conta desativada", "532": "senha expirada",
         "773": "precisa trocar a senha", "701": "conta expirada", "530": "horário não permitido", "531": "estação não permitida"}
MAX_PASSWORD = 256


def validate_config(c: dict) -> Dict[str, str]:
    out = {}
    for k in DEFAULTS:
        v = str(c.get(k, "")).strip()
        if k == "server" and not SERVER_RE.match(v):
            raise ValueError("servidor deve ser ldaps://host[:porta]")
        if k in ("base", "group_dn") and not DN_RE.match(v):
            raise ValueError(f"{k}: DN inválido")
        if k == "bind_user" and not UPN_RE.match(v):
            raise ValueError("usuário de consulta deve ser UPN (usuario@dominio)")
        out[k] = v
    return out


def load_config() -> Dict[str, str]:
    try:
        with open(CONFIG_FILE) as f:
            return validate_config({**DEFAULTS, **json.load(f)})
    except (OSError, ValueError, json.JSONDecodeError):
        return dict(DEFAULTS)


def _atomic_write(path: str, data: bytes, mode: int, gid: Optional[int] = None):
    d = os.path.dirname(path)
    fd, tmp = tempfile.mkstemp(dir=d, prefix=".tmp-")
    try:
        os.fchmod(fd, mode)
        if gid is not None:
            os.fchown(fd, 0, gid)
        os.write(fd, data)
        os.fsync(fd)
        os.close(fd)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.close(fd)
        except OSError:
            pass
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def ca_fingerprint() -> Optional[str]:
    try:
        with open(CA_FILE) as f:
            der = ssl.PEM_cert_to_DER_cert(f.read())
        h = hashlib.sha256(der).hexdigest().upper()
        return ":".join(h[i:i + 2] for i in range(0, len(h), 2))
    except (OSError, ValueError):
        return None


def classify(rc: int, out: str) -> Tuple[str, Optional[str]]:
    """rc/saída do ldapsearch -> estado real (sem segredo)."""
    if rc == 0:
        return "OK", None
    m = re.search(r"data ([0-9a-f]{3})", out)
    if rc == 49:
        return "LDAP_AUTH_FAILED", m.group(1) if m else None
    low = out.lower()
    if "certificate" in low or "tls" in low and ("verify" in low or "handshake" in low):
        return "TLS_ERROR", None
    if rc in (255, 124, -9) or "can't contact" in low or "timed out" in low:
        return "LDAP_UNREACHABLE", None
    return f"LDAP_ERROR rc={rc}", None


def _search(cfg: Dict[str, str], passfile: str, filt: str, attrs, scope_base=False) -> Tuple[int, str]:
    argv = ["ldapsearch", "-LLL", "-x", "-o", "nettimeout=5", "-l", "10", "-H", cfg["server"], "-D", cfg["bind_user"], "-y", passfile,
            "-b", cfg["group_dn"] if scope_base else cfg["base"]] + (["-s", "base"] if scope_base else []) + [filt] + list(attrs)
    env = {"PATH": "/usr/bin:/bin", "LDAPTLS_CACERT": CA_FILE, "LDAPTLS_REQCERT": "demand"}
    try:
        p = subprocess.run(argv, capture_output=True, text=True, timeout=15, env=env)
        return p.returncode, (p.stdout + "\n" + p.stderr)
    except subprocess.TimeoutExpired:
        return 124, "timed out"


def _members(cfg, passfile) -> Dict:
    from .vpn_ad import parse_ldap_members
    t0 = time.monotonic()
    filt = f"(memberOf:1.2.840.113556.1.4.1941:={cfg['group_dn']})"
    rc, out = _search(cfg, passfile, filt, ["sAMAccountName", "displayName", "userAccountControl", "lockoutTime", "pwdLastSet"])
    state, data = classify(rc, out)
    res = {"state": state, "ms": int((time.monotonic() - t0) * 1000)}
    if data:
        res["ad_code"] = data
        res["ad_reason"] = CODES.get(data, data)
    if state == "OK":
        res["items"] = parse_ldap_members(out)
    return res


def dc_certificate(cfg) -> Dict:
    m = re.match(r"^ldaps://([^:/]+)(?::(\d+))?$", cfg["server"])
    host, port = m.group(1), int(m.group(2) or 636)
    try:
        ctx = ssl.create_default_context(cafile=CA_FILE)
        with socket.create_connection((host, port), timeout=5) as s, ctx.wrap_socket(s, server_hostname=host) as t:
            c = t.getpeercert()
        na = ssl.cert_time_to_seconds(c["notAfter"])
        return {"subject": dict(x[0] for x in c.get("subject", ())).get("commonName"), "not_after": c["notAfter"],
                "days_left": int((na - time.time()) // 86400)}
    except (OSError, ssl.SSLError, ValueError, KeyError) as e:
        return {"error": type(e).__name__}


def op_status(test=False) -> Dict:
    cfg = load_config()
    base = {"config": cfg, "ca_fingerprint_sha256": ca_fingerprint(), "credential_present": os.path.exists(PASS_FILE)}
    if not base["credential_present"]:
        return {**base, "state": "NO_CREDENTIAL_FILE", "items": []}
    try:
        base["credential_set_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(os.stat(PASS_FILE).st_mtime))
    except OSError:
        pass
    r = {**base, **_members(cfg, PASS_FILE)}
    if test:
        r["dc_certificate"] = dc_certificate(cfg)
        r["members"] = len(r.get("items", []))
    return r


def op_set_password(pw: str) -> Dict:
    if not isinstance(pw, str) or not (1 <= len(pw) <= MAX_PASSWORD) or "\n" in pw or "\x00" in pw:
        return {"ok": False, "state": "INVALID_INPUT"}
    cfg = load_config()
    with tempfile.TemporaryDirectory() as d:           # PrivateTmp do serviço; diretório 0700
        tmp = os.path.join(d, "p")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        os.write(fd, pw.encode())
        os.close(fd)
        rc, out = _search(cfg, tmp, "(objectClass=group)", ["cn"], scope_base=True)   # bind + leitura do grupo
        state, data = classify(rc, out)
        if state != "OK":
            return {"ok": False, "state": state, "ad_code": data, "ad_reason": CODES.get(data or "", None), "replaced": False}
        os.makedirs(os.path.dirname(PASS_FILE), mode=0o700, exist_ok=True)
        _atomic_write(PASS_FILE, pw.encode(), 0o600)
    return {"ok": True, "state": "OK", "replaced": True, "set_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}


def op_set_config(c: dict) -> Dict:
    try:
        cfg = validate_config(c)
    except ValueError as e:
        return {"ok": False, "state": "INVALID_INPUT", "error": str(e)}
    # sem CAP_CHOWN: o grupo fw-control vem do setgid do diretório /etc/fw-control/vpn-ad (2750 root:fw-control)
    _atomic_write(CONFIG_FILE, (json.dumps(cfg, indent=1) + "\n").encode(), 0o640)
    return {"ok": True, "config": cfg}


def dispatch(req: dict) -> Dict:
    op = req.get("op")
    if op == "status" and set(req) == {"op"}:
        return op_status()
    if op == "test" and set(req) == {"op"}:
        return op_status(test=True)
    if op == "get_config" and set(req) == {"op"}:
        return {"ok": True, "config": load_config(), "ca_fingerprint_sha256": ca_fingerprint(), "credential_present": os.path.exists(PASS_FILE),
                "credential_set_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(os.stat(PASS_FILE).st_mtime)) if os.path.exists(PASS_FILE) else None}
    if op == "set_password" and set(req) == {"op", "password"}:
        return op_set_password(req["password"])
    if op == "set_config" and set(req) == {"op", "config"} and isinstance(req["config"], dict):
        return op_set_config(req["config"])
    return {"ok": False, "error": "bad request"}


def handle(conn: socket.socket, uids):
    pid, uid, gid = struct.unpack("3i", conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))
    if uid not in uids:
        conn.sendall(b'{"ok":false,"error":"peer not allowed"}\n')
        return
    conn.settimeout(5)
    buf = b""
    while b"\n" not in buf and len(buf) < 4096:
        chunk = conn.recv(4096)
        if not chunk:
            break
        buf += chunk
    try:
        req = json.loads(buf.split(b"\n")[0] or b"{}")
        res = dispatch(req) if isinstance(req, dict) else {"ok": False, "error": "bad request"}
    except (json.JSONDecodeError, UnicodeDecodeError):
        res = {"ok": False, "error": "bad request"}
    finally:
        buf = b""
    conn.settimeout(60)
    conn.sendall((json.dumps(res) + "\n").encode())


def client(req: dict, path: Optional[str] = None, timeout=40) -> dict:
    path = path or os.environ.get("FWC_LDAP_SOCKET", "/run/fw-control/ldap.sock")
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(timeout)
    s.connect(path)
    s.sendall((json.dumps(req) + "\n").encode())
    data = b""
    while not data.endswith(b"\n"):
        c = s.recv(1 << 20)
        if not c:
            break
        data += c
    s.close()
    return json.loads(data)


def main():
    from .snapshot_helper import allowed_uids
    uids = allowed_uids()
    sock = socket.socket(fileno=3) if os.environ.get("LISTEN_FDS") == "1" else None
    if sock is None:
        path = sys.argv[1] if len(sys.argv) > 1 else "/run/fw-control/ldap.sock"
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        if os.path.exists(path):
            os.unlink(path)
        sock.bind(path)
        os.chmod(path, 0o660)
        sock.listen(4)
    while True:
        conn, _ = sock.accept()
        with conn:
            try:
                handle(conn, uids)
            except (OSError, ValueError):
                pass


if __name__ == "__main__":
    main()
