"""fw-control-vpn-pki-helper — ciclo de vida dos usuários da VPN por certificado (openvpn-server@infra).

Autorizado pelo owner em 2026-11-23 ("quero revogar e criar via web"). Reusa o procedimento EXISTENTE e já usado em
produção (/usr/local/sbin/mooo-vpn: easy-rsa 3, PKI /etc/openvpn/infra-pki, CRL publicada em /etc/openvpn/server,
registro em /var/lib/mooo-vpn/acoes.log). Nada novo é inventado na PKI.

* AF_UNIX (socket activation), peer validado por SO_PEERCRED (só o usuário da API).
* Ops enumeradas: list | create | revoke | profile. Único argumento: nome validado por regex (o mesmo do mooo-vpn) e
  o autor (username do painel, também validado) — vai para o acoes.log como "<autor>@fwcontrol".
* NUNCA reinicia/recarrega o OpenVPN: o servidor relê a CRL a cada conexão nova; revogar derruba só a sessão daquele
  CN pela gerência 127.0.0.1:7505 (mesmo comportamento do mooo-vpn/painel antigo).
* O .ovpn contém a chave privada do usuário: é devolvido apenas na op `profile`, nunca logado.
"""
from __future__ import annotations

import importlib.machinery
import importlib.util
import json
import os
import re
import socket
import struct
import sys
import threading
from typing import Dict, Optional

MOOO_VPN = os.environ.get("FWC_MOOO_VPN", "/usr/local/sbin/mooo-vpn")
AUTHOR_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_LOCK = threading.Lock()
_mod = None


def tool():
    """Carrega o mooo-vpn como módulo (é um script Python sem extensão)."""
    global _mod
    if _mod is None:
        loader = importlib.machinery.SourceFileLoader("mooo_vpn", MOOO_VPN)
        spec = importlib.util.spec_from_loader("mooo_vpn", loader)
        m = importlib.util.module_from_spec(spec)
        loader.exec_module(m)
        _mod = m
    return _mod


def op_list() -> Dict:
    t = tool()
    users, on = t.usuarios(), t.conectados()
    rows = []
    for cn, state in sorted(users.items(), key=lambda kv: kv[0].lower()):
        c = on.get(cn) or {}
        rows.append({"cn": cn, "name": cn[len(t.PREFIXO):], "state": state, "connected": cn in on,
                     "real_ip": c.get("real"), "vpn_ip": c.get("vpn"), "since": c.get("desde")})
    return {"ok": True, "users": rows, "prefix": t.PREFIXO, "remotes": [t.REMOTE, t.REMOTE2]}


def _name(req) -> str:
    n = req.get("name")
    if not isinstance(n, str):
        raise ValueError("nome ausente")
    cn = tool().cn_de(n)          # valida (regex do mooo-vpn) e normaliza para InfraMais-<nome>
    return cn


def _author(req) -> str:
    a = req.get("author")
    if not isinstance(a, str) or not AUTHOR_RE.match(a):
        raise ValueError("autor inválido")
    return f"{a}@fwcontrol"


def op_create(req) -> Dict:
    t = tool()
    cn = _name(req)
    with _LOCK:
        cn = t.criar(cn, _author(req))
    return {"ok": True, "cn": cn}


def op_revoke(req) -> Dict:
    t = tool()
    cn = _name(req)
    with _LOCK:
        cn = t.revogar(cn, _author(req))
    still_on = cn in t.conectados()
    return {"ok": True, "cn": cn, "session_killed_requested": True, "still_listed_connected": still_on}


def op_profile(req) -> Dict:
    t = tool()
    cn = _name(req)
    if t.usuarios().get(cn) != "ativo":
        raise ValueError(f"{cn} não está ativo")
    text = t.perfil(cn)
    t.registra(f"baixar {cn}", _author(req))
    return {"ok": True, "cn": cn, "ovpn": text}


OPS = {"list": lambda req: op_list(), "create": op_create, "revoke": op_revoke, "profile": op_profile}
ALLOWED_KEYS = {"op", "name", "author"}


def dispatch(req: dict) -> Dict:
    if not isinstance(req, dict) or not set(req) <= ALLOWED_KEYS or req.get("op") not in OPS:
        return {"ok": False, "error": "bad request"}
    try:
        return OPS[req["op"]](req)
    except ValueError as e:
        return {"ok": False, "error": str(e)[:200], "kind": "VALIDATION"}
    except Exception as e:      # erro do easy-rsa etc.: mensagem curta, sem segredos
        return {"ok": False, "error": str(e)[:300], "kind": "TOOL_ERROR"}


def handle(conn: socket.socket, uids):
    pid, uid, gid = struct.unpack("3i", conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))
    if uid not in uids:
        conn.sendall(b'{"ok":false,"error":"peer not allowed"}\n')
        return
    conn.settimeout(5)
    buf = b""
    while b"\n" not in buf and len(buf) < 1024:
        chunk = conn.recv(1024)
        if not chunk:
            break
        buf += chunk
    try:
        req = json.loads(buf.split(b"\n")[0] or b"{}")
        res = dispatch(req)
    except (json.JSONDecodeError, UnicodeDecodeError):
        res = {"ok": False, "error": "bad request"}
    conn.settimeout(120)
    conn.sendall((json.dumps(res) + "\n").encode())


def client(req: dict, path: Optional[str] = None, timeout=120) -> dict:
    path = path or os.environ.get("FWC_VPNPKI_SOCKET", "/run/fw-control/vpnpki.sock")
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
        path = sys.argv[1] if len(sys.argv) > 1 else "/run/fw-control/vpnpki.sock"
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
