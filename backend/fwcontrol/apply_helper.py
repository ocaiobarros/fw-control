"""fw-control-apply-helper — aplica as regras gerenciadas pelo painel no firewall de PRODUÇÃO.

Autorizado pelo owner em 2026-12-02 ("pode seguir com a escrita no firewall"), com as condições:
  * escreve SÓ nas chains do produto (fwc_input / fwc_forward + desvio fwc:hook) e na tabela ip fwcontrol;
    nunca altera regras dos scripts da InfraMais, do Tailscale ou das VPNs;
  * valida antes (guarda de módulos do kernel — INC-001 — e `nft -c`); aplica numa transação única;
  * toda aplicação nasce PENDENTE e é desfeita sozinha em 120 s por um temporizador systemd independente
    (systemd-run), a menos que seja confirmada — funciona mesmo se a API, o painel ou este helper caírem.

AF_UNIX (socket activation), peer validado por SO_PEERCRED. Ops: status | plan | apply | confirm | rollback.
CLI (só root, chamada pelo systemd): `rollback <tx>` (temporizador) e `reapply` (após o inframais-rede recriar as tabelas).
"""
from __future__ import annotations

import fcntl
import json
import os
import re
import socket
import struct
import subprocess
import sys
import time
import uuid
from contextlib import contextmanager
from typing import Callable, Dict, List, Optional

from . import managed
from .kmod_guard import check_ruleset

STATE = os.environ.get("FWC_APPLY_STATE", "/var/lib/fw-control-apply")
NFT = os.environ.get("FWC_NFT", "/usr/sbin/nft")
CONFIRM_S = 120
TX_RE = re.compile(r"^[a-f0-9]{12}$")
AUTHOR_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
Runner = Callable[[List[str], Optional[str]], subprocess.CompletedProcess]


def _run(argv: List[str], stdin: Optional[str] = None) -> subprocess.CompletedProcess:
    return subprocess.run(argv, input=stdin, capture_output=True, text=True, timeout=30)


class Helper:
    def __init__(self, runner: Runner = _run, state: str = STATE, ifaces: Optional[Callable[[], set]] = None,
                 kmod=check_ruleset, now=time.time):
        self.run, self.dir, self.kmod, self.now = runner, state, kmod, now
        self.ifaces = ifaces or (lambda: set(os.listdir("/sys/class/net")))
        os.makedirs(state, mode=0o700, exist_ok=True)

    # ------------------------------------------------------------ estado
    def _p(self, name):
        return os.path.join(self.dir, name)

    def _load(self, name, default=None):
        try:
            with open(self._p(name)) as f:
                return json.load(f)
        except (OSError, json.JSONDecodeError):
            return default

    def _save(self, name, data):
        tmp = self._p(name + ".tmp")
        with open(tmp, "w") as f:
            json.dump(data, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, self._p(name))

    def _drop(self, name):
        try:
            os.remove(self._p(name))
        except OSError:
            pass

    def _log(self, **e):
        with open(self._p("log.jsonl"), "a") as f:
            f.write(json.dumps({"ts": self.now(), **e}, ensure_ascii=False) + "\n")

    @contextmanager
    def lock(self):
        fd = os.open(self._p(".lock"), os.O_CREAT | os.O_RDWR, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
            os.close(fd)

    def active(self) -> dict:
        return self._load("active.json", {"rules": [], "tx": None, "by": None, "at": None})

    # ------------------------------------------------------------ nft
    def _nft_json(self) -> dict:
        r = self.run([NFT, "-j", "list", "ruleset"], None)
        if r.returncode != 0:
            raise RuntimeError("nft list falhou: " + (r.stderr or "")[:200])
        return json.loads(r.stdout)

    def _build(self, rules: List[dict]):
        norm = managed.normalize_all(rules, self.ifaces())
        comp = managed.compile_rules(norm)
        hooks = managed.find_hooks(self._nft_json())
        text = managed.script(comp, hooks)
        ok, missing = self.kmod(text)
        if not ok:
            raise managed.Invalid("exigiria carregar módulo(s) do kernel não carregados: " + ", ".join(missing) + " (INC-001: recusado)")
        return norm, comp, hooks, text

    def _apply_text(self, text: str):
        chk = self.run([NFT, "-c", "-f", "-"], text)
        if chk.returncode != 0:
            raise managed.Invalid("o nftables recusou a configuração: " + (chk.stderr or "")[:300])
        r = self.run([NFT, "-f", "-"], text)
        if r.returncode != 0:
            raise RuntimeError("nft -f falhou (nada foi aplicado — transação atômica): " + (r.stderr or "")[:300])

    def _verify(self, comp: Dict[str, List[str]], hooks) -> List[str]:
        j = self._nft_json().get("nftables", [])
        probs = []
        for key, (fam, table, _base, chain) in (("input", managed.INPUT), ("forward", managed.FORWARD)):
            if hooks.get(key) is None:
                continue
            n = sum(1 for i in j if "rule" in i and i["rule"].get("table") == table and i["rule"].get("chain") == chain
                    and i["rule"].get("family") == fam)
            if n != len(comp[key]):
                probs.append(f"{table}/{chain}: esperado {len(comp[key])} regra(s), encontrado {n}")
        h2 = managed.find_hooks({"nftables": j})
        for key in ("input", "forward"):
            if hooks.get(key) is not None and not (h2.get(key) or {}).get("present"):
                probs.append(f"desvio fwc:hook ausente em {key}")
        n = sum(1 for i in j if "rule" in i and i["rule"].get("table") == "fwcontrol" and i["rule"].get("chain") == "prerouting")
        if n != len(comp["nat"]):
            probs.append(f"fwcontrol/prerouting: esperado {len(comp['nat'])}, encontrado {n}")
        return probs

    def _arm(self, tx: str) -> None:
        r = self.run(["systemd-run", f"--unit=fwc-rollback-{tx}", f"--on-active={CONFIRM_S}", "--timer-property=AccuracySec=1s",
                      "--setenv=PYTHONPATH=/usr/lib/fw-control", "--description=fw-control: desfazer automatico se nao confirmado",
                      "-p", "CapabilityBoundingSet=CAP_NET_ADMIN", "-p", "NoNewPrivileges=yes", "-p", "ProtectSystem=strict",
                      "-p", "ReadWritePaths=/var/lib/fw-control-apply", "-p", "ProtectKernelModules=yes",
                      "/usr/bin/python3", "-m", "fwcontrol.apply_helper", "rollback", tx], None)
        if r.returncode != 0:
            raise RuntimeError("não foi possível armar o desfazer automático (nada foi aplicado): " + (r.stderr or "")[:200])

    def _disarm(self, tx: str) -> None:
        self.run(["systemctl", "stop", f"fwc-rollback-{tx}.timer"], None)

    # ------------------------------------------------------------ ops
    def status(self) -> dict:
        a = self.active()
        p = self._load("pending.json")
        try:
            hooks = managed.find_hooks(self._nft_json())
        except Exception as e:     # noqa: BLE001
            hooks = {"error": str(e)[:200]}
        if p:
            p = {k: p[k] for k in ("tx", "by", "at", "deadline", "rules", "reason", "changes")}
            p["remaining_s"] = max(0, int(p["deadline"] - self.now()))
        return {"ok": True, "active": a, "pending": p, "hooks": hooks, "confirm_s": CONFIRM_S}

    def plan(self, req) -> dict:
        norm, comp, hooks, text = self._build(req.get("rules"))
        return {"ok": True, "rules": norm, "script": text, "changes": managed.diff(self.active()["rules"], norm),
                "warnings": managed.lockout_warnings(norm), "hooks": hooks}

    def apply(self, req) -> dict:
        author = _author(req)
        with self.lock():
            if self._load("pending.json"):
                raise managed.Invalid("já existe uma alteração aguardando confirmação — confirme ou desfaça antes")
            prev = self.active()
            norm, comp, hooks, text = self._build(req.get("rules"))
            changes = managed.diff(prev["rules"], norm)
            if not changes:
                raise managed.Invalid("nenhuma mudança em relação ao que está aplicado")
            tx = uuid.uuid4().hex[:12]
            pend = {"tx": tx, "by": author, "at": self.now(), "deadline": self.now() + CONFIRM_S, "rules": norm,
                    "prev": prev, "reason": str(req.get("reason") or "")[:200], "changes": changes, "script": text}
            self._save("pending.json", pend)
            try:
                self._arm(tx)                          # sem desfazer automático, não aplica
            except Exception:
                self._drop("pending.json")
                raise
            try:
                self._apply_text(text)
            except Exception as e:
                self._disarm(tx)
                self._drop("pending.json")
                self._log(op="apply", tx=tx, by=author, result="FAILED", error=str(e)[:300])
                raise
            probs = self._verify(comp, hooks)
            if probs:
                self._log(op="apply", tx=tx, by=author, result="VERIFY_FAILED", problems=probs)
                self._rollback_locked(tx, "verify")
                raise RuntimeError("verificação pós-aplicação falhou, alteração desfeita: " + "; ".join(probs))
            self._log(op="apply", tx=tx, by=author, result="PENDING", changes=len(changes), reason=pend["reason"])
            return {"ok": True, "tx": tx, "deadline": pend["deadline"], "confirm_s": CONFIRM_S, "changes": changes}

    def confirm(self, req) -> dict:
        author = _author(req)
        tx = _tx(req)
        with self.lock():
            p = self._load("pending.json")
            if not p or p["tx"] != tx:
                raise managed.Invalid("não há alteração pendente com esse id (pode já ter sido desfeita pelo tempo)")
            if self.now() > p["deadline"]:
                raise managed.Invalid("prazo de confirmação expirado — a alteração está sendo desfeita")
            self._disarm(tx)
            self._save("active.json", {"rules": p["rules"], "tx": tx, "by": p["by"], "at": p["at"], "confirmed_by": author,
                                       "confirmed_at": self.now(), "script": p["script"]})
            self._drop("pending.json")
            self._log(op="confirm", tx=tx, by=author, result="COMMITTED")
            return {"ok": True, "tx": tx, "committed": True}

    def _rollback_locked(self, tx: str, by: str) -> dict:
        p = self._load("pending.json")
        if not p or p["tx"] != tx:
            return {"ok": True, "tx": tx, "noop": True}
        prev_rules = (p.get("prev") or {}).get("rules", [])
        _n, comp, hooks, text = self._build(prev_rules)
        self._apply_text(text)
        self._drop("pending.json")
        self._disarm(tx)
        self._log(op="rollback", tx=tx, by=by, result="RESTORED", restored_rules=len(prev_rules))
        return {"ok": True, "tx": tx, "restored": True}

    def rollback(self, req) -> dict:
        author = _author(req) if req.get("author") != "watchdog" else "watchdog"
        tx = _tx(req)
        with self.lock():
            return self._rollback_locked(tx, author)

    def reapply(self) -> dict:
        """Após o inframais-rede recriar as tabelas: reaplica o conjunto vigente (pendente, se houver; senão o confirmado)."""
        with self.lock():
            p = self._load("pending.json")
            if p and self.now() > p["deadline"]:       # ex.: reboot com alteração pendente (o temporizador transitório some)
                self._log(op="reapply", note="pendente expirada sem confirmação → desfeita", tx=p["tx"])
                return self._rollback_locked(p["tx"], "reapply-expired")
            rules = p["rules"] if p else self.active()["rules"]
            _n, comp, hooks, text = self._build(rules)
            self._apply_text(text)
            self._log(op="reapply", result="OK", rules=len(rules), pending=bool(p))
            return {"ok": True, "rules": len(rules)}

    def guard(self) -> dict:
        """A cada minuto (timer): se os scripts recriaram as tabelas (some o desvio/as regras do painel), reaplica.
        Não faz nada quando o estado real já confere ou quando o painel não tem regras."""
        p = self._load("pending.json")
        if p and self.now() > p["deadline"] + 30:          # temporizador perdido (reboot/erro): desfaz
            return self.reapply()
        rules = p["rules"] if p else self.active()["rules"]
        if not rules:
            return {"ok": True, "noop": "sem regras do painel"}
        comp = managed.compile_rules(managed.normalize_all(rules, self.ifaces()))
        hooks = managed.find_hooks(self._nft_json())
        if not self._verify(comp, hooks):
            return {"ok": True, "noop": "estado confere"}
        return self.reapply()

    def history(self, limit=50) -> dict:
        try:
            with open(self._p("log.jsonl")) as f:
                lines = f.readlines()[-limit:]
        except OSError:
            lines = []
        return {"ok": True, "events": [json.loads(l) for l in reversed(lines) if l.strip()]}


def _author(req) -> str:
    a = req.get("author")
    if not isinstance(a, str) or not AUTHOR_RE.match(a):
        raise managed.Invalid("autor inválido")
    return a


def _tx(req) -> str:
    t = req.get("tx")
    if not isinstance(t, str) or not TX_RE.match(t):
        raise managed.Invalid("tx inválido")
    return t


ALLOWED_KEYS = {"op", "rules", "author", "reason", "tx"}


def dispatch(h: Helper, req: dict) -> dict:
    ops = {"status": lambda r: h.status(), "plan": h.plan, "apply": h.apply, "confirm": h.confirm,
           "rollback": h.rollback, "history": lambda r: h.history()}
    if not isinstance(req, dict) or not set(req) <= ALLOWED_KEYS or req.get("op") not in ops:
        return {"ok": False, "error": "bad request"}
    try:
        return ops[req["op"]](req)
    except managed.Invalid as e:
        return {"ok": False, "error": str(e)[:400], "kind": "VALIDATION"}
    except Exception as e:      # noqa: BLE001
        return {"ok": False, "error": str(e)[:400], "kind": "APPLY_ERROR"}


def handle(h: Helper, conn: socket.socket, uids):
    pid, uid, gid = struct.unpack("3i", conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))
    if uid not in uids:
        conn.sendall(b'{"ok":false,"error":"peer not allowed"}\n')
        return
    conn.settimeout(5)
    buf = b""
    while b"\n" not in buf and len(buf) < 512 * 1024:
        chunk = conn.recv(65536)
        if not chunk:
            break
        buf += chunk
    try:
        res = dispatch(h, json.loads(buf.split(b"\n")[0] or b"{}"))
    except (json.JSONDecodeError, UnicodeDecodeError):
        res = {"ok": False, "error": "bad request"}
    conn.settimeout(60)
    conn.sendall((json.dumps(res, ensure_ascii=False) + "\n").encode())


def client(req: dict, path: Optional[str] = None, timeout=60) -> dict:
    path = path or os.environ.get("FWC_APPLY_SOCKET", "/run/fw-control/apply.sock")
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
    if len(sys.argv) >= 2 and sys.argv[1] in ("rollback", "reapply", "guard"):
        if os.geteuid() != 0:
            sys.exit("somente root")
        h = Helper()
        try:
            res = (h.reapply() if sys.argv[1] == "reapply" else h.guard() if sys.argv[1] == "guard"
                   else dispatch(h, {"op": "rollback", "tx": sys.argv[2], "author": "watchdog"}))
        except Exception as e:      # noqa: BLE001
            res = {"ok": False, "error": str(e)[:400]}
        print(json.dumps(res, ensure_ascii=False))
        sys.exit(0 if res.get("ok") else 1)
    from .snapshot_helper import allowed_uids
    uids = allowed_uids()
    h = Helper()
    sock = socket.socket(fileno=3) if os.environ.get("LISTEN_FDS") == "1" else None
    if sock is None:
        sys.exit("use via systemd socket activation")
    while True:
        conn, _ = sock.accept()
        with conn:
            try:
                handle(h, conn, uids)
            except (OSError, ValueError):
                pass


if __name__ == "__main__":
    main()
