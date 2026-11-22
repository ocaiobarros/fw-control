"""VPN infra-ad (login do Active Directory): eventos, sessões por usuário, relatório e desconexão.

Fontes: syslog do host (tags openvpn-auth-ad / openvpn-session-ad, gravados pelos scripts da instância) extraído pelo
coletor para um arquivo persistente limitado; status da instância; membros do grupo via conta de serviço SOMENTE LEITURA
(se existir). Única ação de escrita (autorizada pelo owner em 2026-11-21): `kill <usuario>` na gerência 127.0.0.1:7506
da infra-ad — nunca na infra (7505).
"""
from __future__ import annotations

import csv
import io
import json
import os
import re
import socket
from typing import Dict, Iterable, List, Optional

MGMT_HOST, MGMT_PORT = "127.0.0.1", 7506          # infra-ad; a infra (7505) NUNCA é tocada
USER_RE = re.compile(r"^[a-z0-9._-]{1,64}$")
EVENTS_FILE = "vpnad-events.jsonl"
EVENTS_MAX_BYTES = 20 << 20
TAGS = ("openvpn-auth-ad", "openvpn-session-ad")
REASONS = {"senha-incorreta-ou-usuario-inexistente": "senha incorreta ou usuário inexistente (52e)", "precisa-trocar-senha": "precisa trocar a senha (773)",
           "senha-expirada": "senha expirada (532)", "conta-desativada": "conta desativada (533)", "conta-bloqueada": "conta bloqueada (775)",
           "conta-expirada": "conta expirada (701)", "fora-do-grupo-GG_VPN_Usuarios-ou-desativada": "fora do grupo GG_VPN_Usuarios",
           "ad-inacessivel": "AD inacessível", "formato": "usuário em formato inválido", "senha-vazia": "senha vazia", "sem-credenciais": "sem credenciais"}


def _kv(msg: str) -> Dict[str, str]:
    return dict(re.findall(r"(\w+)=(\S+)", msg))


def parse_event(ident: str, message: str, ts_us: int) -> Optional[dict]:
    kv = _kv(message)
    if ident == "openvpn-session-ad":
        if message.startswith("CONNECT "):
            real = kv.get("real", "?").rsplit(":", 1)[0]
            return {"ts_us": ts_us, "type": "CONNECT", "user": kv.get("user"), "real_ip": real, "vpn_ip": kv.get("vpn")}
        if message.startswith("DISCONNECT "):
            def i(k):
                try:
                    return int(kv.get(k, ""))
                except ValueError:
                    return None
            return {"ts_us": ts_us, "type": "DISCONNECT", "user": kv.get("user"), "real_ip": kv.get("real"), "vpn_ip": kv.get("vpn"),
                    "rx": i("rx"), "tx": i("tx"), "duration_s": i("dur")}
    if ident == "openvpn-auth-ad":
        if " OK " in f" {message} ":
            return {"ts_us": ts_us, "type": "AUTH_OK", "user": kv.get("user"), "real_ip": kv.get("ip")}
        if "NEGADO" in message:
            m = kv.get("motivo", "?")
            return {"ts_us": ts_us, "type": "AUTH_FAIL", "user": kv.get("user"), "real_ip": kv.get("ip"), "reason": m,
                    "reason_text": REASONS.get(m, m), "ad_code": kv.get("data")}
    return None


def append_events(directory: str, entries: Iterable[dict]) -> int:
    """Extrai do lote do journald só os eventos da infra-ad e anexa ao arquivo persistente (rotação simples)."""
    out = []
    for e in entries:
        if e.get("ident") in TAGS:
            ev = parse_event(e["ident"], e.get("message", ""), e["ts_us"])
            if ev:
                out.append(ev)
    if not out:
        return 0
    p = os.path.join(directory, EVENTS_FILE)
    if os.path.exists(p) and os.path.getsize(p) > EVENTS_MAX_BYTES:
        os.replace(p, p + ".1")
    with open(p, "a", encoding="utf-8") as f:
        for ev in out:
            f.write(json.dumps(ev, separators=(",", ":")) + "\n")
    return len(out)


def read_events(directory: str, since_us: Optional[int] = None, until_us: Optional[int] = None, user: Optional[str] = None) -> List[dict]:
    evs = []
    for name in (EVENTS_FILE + ".1", EVENTS_FILE):
        p = os.path.join(directory, name)
        if not os.path.exists(p):
            continue
        with open(p, encoding="utf-8", errors="replace") as f:
            for l in f:
                try:
                    e = json.loads(l)
                except json.JSONDecodeError:
                    continue
                if since_us and e["ts_us"] < since_us or until_us and e["ts_us"] > until_us or user and e.get("user") != user:
                    continue
                evs.append(e)
    evs.sort(key=lambda e: e["ts_us"])
    return evs


def sessions(events: List[dict], now_us: Optional[int] = None) -> List[dict]:
    """Pareia CONNECT→DISCONNECT por (usuário, IP da VPN). Sessão sem fim = aberta. Base do vínculo IP-VPN → usuário."""
    open_: Dict[tuple, dict] = {}
    out: List[dict] = []
    for e in events:
        key = (e.get("user"), e.get("vpn_ip"))
        if e["type"] == "CONNECT":
            if key in open_:   # reconexão sem DISCONNECT observado: fecha a anterior sem bytes
                out.append({**open_.pop(key), "end_us": e["ts_us"], "closed_by": "nova-conexao"})
            open_[key] = {"user": e["user"], "real_ip": e.get("real_ip"), "vpn_ip": e.get("vpn_ip"), "start_us": e["ts_us"], "end_us": None,
                          "rx": None, "tx": None, "duration_s": None}
        elif e["type"] == "DISCONNECT":
            s = open_.pop(key, None) or {"user": e["user"], "real_ip": e.get("real_ip"), "vpn_ip": e.get("vpn_ip"), "start_us": None}
            out.append({**s, "end_us": e["ts_us"], "rx": e.get("rx"), "tx": e.get("tx"), "duration_s": e.get("duration_s"), "closed_by": "disconnect"})
    out += [{**s, "open": True} for s in open_.values()]
    return sorted(out, key=lambda s: s.get("start_us") or s.get("end_us") or 0, reverse=True)


def who_had_ip(sess: List[dict], vpn_ip: str, ts_us: int) -> Optional[str]:
    for s in sess:
        if s.get("vpn_ip") == vpn_ip and (s.get("start_us") or 0) <= ts_us and (s.get("end_us") is None or ts_us <= s["end_us"]):
            return s.get("user")
    return None


def to_csv(sess: List[dict]) -> str:
    from datetime import datetime, timezone
    iso = lambda us: datetime.fromtimestamp(us / 1e6, tz=timezone.utc).isoformat() if us else ""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["usuario", "ip_publico", "ip_vpn", "inicio_utc", "fim_utc", "duracao_s", "bytes_recebidos", "bytes_enviados", "status"])
    for s in sess:
        w.writerow([s.get("user"), s.get("real_ip"), s.get("vpn_ip"), iso(s.get("start_us")), iso(s.get("end_us")), s.get("duration_s") or "",
                    s.get("rx") if s.get("rx") is not None else "", s.get("tx") if s.get("tx") is not None else "", "aberta" if s.get("open") else "encerrada"])
    return buf.getvalue()


def parse_ldap_members(text: str) -> List[dict]:
    out, cur = [], {}
    for line in (text or "").splitlines() + [""]:
        if not line.strip():
            if cur.get("sAMAccountName"):
                uac = int(cur.get("userAccountControl", "0") or 0)
                out.append({"user": cur["sAMAccountName"].lower(), "display_name": cur.get("displayName"), "disabled": bool(uac & 2),
                            "locked": cur.get("lockoutTime", "0") not in ("0", ""), "must_change_password": cur.get("pwdLastSet") == "0"})
            cur = {}
            continue
        if ":" in line and not line.startswith(" "):
            k, _, v = line.partition(":")
            cur[k] = v.strip()
    return sorted(out, key=lambda x: x["user"])


def disconnect(user: str, timeout: float = 5.0) -> Dict[str, str]:
    """`kill <usuario>` na gerência da infra-ad (127.0.0.1:7506). Valida o usuário; nunca usa outra porta."""
    if not USER_RE.match(user):
        raise ValueError("usuário inválido")
    with socket.create_connection((MGMT_HOST, MGMT_PORT), timeout=timeout) as s:
        f = s.makefile("rwb", buffering=0)
        banner = f.readline().decode(errors="replace")
        s.sendall(f"kill {user}\n".encode())
        resp = f.readline().decode(errors="replace").strip()
        s.sendall(b"quit\n")
    return {"banner": banner.strip()[:120], "response": resp[:300], "ok": resp.startswith("SUCCESS")}
