"""Histórico de conexões da VPN por certificado (openvpn-server@infra), a partir do journald do host.

Fonte: op `journal.openvpn.history` do snapshot-helper (journalctl -u openvpn-server@infra, últimos 90 dias, só as linhas de
conexão/desconexão/rejeição, via -g). Nenhum dado é inventado: bytes não aparecem no log → N/A.

Pareamento exato por (CN, IP real:porta) — é a chave que o próprio OpenVPN usa no prefixo das linhas.
"""
from __future__ import annotations

import csv
import io
import json
import re
from datetime import datetime, timezone
from typing import Dict, List, Optional

GREP = ("Peer Connection Initiated|Inactivity timeout|client-instance exiting|remote-exit|connection-reset|is revoked|"
        "VERIFY ERROR|pool returned|SIGTERM")
_ADDR = r"(\d{1,3}(?:\.\d{1,3}){3}:\d{1,5})"
RE_CONNECT = re.compile(rf"^{_ADDR} \[([^\]]+)\] Peer Connection Initiated")
RE_POOL = re.compile(rf"^([^/\s]+)/{_ADDR} MULTI_sva: pool returned IPv4=([\d.]+)")
RE_END = re.compile(rf"^([^/\s]+)/{_ADDR} .*?(Inactivity timeout|client-instance exiting|remote-exit|connection-reset|SIGTERM)")
RE_REJECT = re.compile(rf"^(?:([^/\s]+)/)?{_ADDR} .*?(is revoked|VERIFY ERROR[^,]*)")
END_TEXT = {"Inactivity timeout": "inatividade (cliente parou de responder)", "client-instance exiting": "encerrada pelo servidor",
            "remote-exit": "cliente desconectou", "connection-reset": "conexão reiniciada", "SIGTERM": "encerrada (SIGTERM)"}


def parse_events(journal_json: str) -> List[dict]:
    out: List[dict] = []
    for line in journal_json.splitlines():
        try:
            e = json.loads(line)
            ts = int(e["__REALTIME_TIMESTAMP"])
        except (ValueError, KeyError, TypeError):
            continue
        msg = e.get("MESSAGE")
        if isinstance(msg, list):
            msg = bytes(msg).decode("utf-8", errors="replace")
        msg = str(msg or "")
        m = RE_CONNECT.match(msg)
        if m:
            out.append({"ts_us": ts, "type": "CONNECT", "user": m.group(2), "real": m.group(1)})
            continue
        m = RE_POOL.match(msg)
        if m:
            out.append({"ts_us": ts, "type": "VPN_IP", "user": m.group(1), "real": m.group(2), "vpn_ip": m.group(3)})
            continue
        m = RE_END.match(msg)
        if m:
            out.append({"ts_us": ts, "type": "DISCONNECT", "user": m.group(1), "real": m.group(2), "reason": END_TEXT.get(m.group(3), m.group(3))})
            continue
        m = RE_REJECT.match(msg)
        if m:
            out.append({"ts_us": ts, "type": "REJECTED", "user": m.group(1), "real": m.group(2), "reason": m.group(3)})
    order = {"CONNECT": 0, "VPN_IP": 1, "DISCONNECT": 2, "REJECTED": 3}    # mesmo timestamp: conexão antes do IP/fim
    out.sort(key=lambda x: (x["ts_us"], order[x["type"]]))
    return out


def sessions(events: List[dict]) -> List[dict]:
    open_: Dict[tuple, dict] = {}
    out: List[dict] = []
    for e in events:
        key = (e.get("user"), e.get("real"))
        if e["type"] == "CONNECT":
            # sem duplicate-cn no servidor: nova conexão do MESMO certificado derruba a anterior (e reaproveita o IP da VPN)
            inherited = None
            for k in [k for k in open_ if k[0] == e.get("user")]:
                prev = open_.pop(k)
                inherited = prev.get("vpn_ip") or inherited
                out.append({**prev, "end_us": e["ts_us"], "end_reason": "substituída por nova conexão do mesmo usuário"})
            open_[key] = {"user": e["user"], "real_ip": e["real"].rsplit(":", 1)[0], "real": e["real"], "vpn_ip": inherited,
                          "start_us": e["ts_us"], "end_us": None}
        elif e["type"] == "VPN_IP" and key in open_:   # pool explícito vence o herdado
            open_[key]["vpn_ip"] = e["vpn_ip"]
        elif e["type"] == "DISCONNECT" and key in open_:   # várias linhas de fim por sessão: a primeira fecha
            out.append({**open_.pop(key), "end_us": e["ts_us"], "end_reason": e["reason"]})
    out += [{**s, "open": True} for s in open_.values()]
    for s in out:
        s["duration_s"] = (s["end_us"] - s["start_us"]) // 1_000_000 if s.get("end_us") else None
    return sorted(out, key=lambda s: s["start_us"], reverse=True)


def reconcile(ss: List[dict], connected: Optional[Dict[tuple, dict]]) -> List[dict]:
    """Sessão sem fim no log só é 'aberta' se o status ATUAL do servidor a lista (CN, IP:porta). Senão o fim não foi
    registrado (ex.: reinício do serviço não loga desconexão por usuário) → end_unknown, sem inventar horário.
    Bytes: só para sessões abertas, vindos do status (contadores reais)."""
    if connected is None:
        return ss
    for s in ss:
        if s.get("open"):
            c = connected.get((s["user"], s.get("real")))
            if c:
                s["rx"], s["tx"] = c.get("bytes_received"), c.get("bytes_sent")
            else:
                s.pop("open", None)
                s["end_unknown"] = True
                s["end_reason"] = "fim não registrado no log (ex.: reinício do serviço)"
    return ss


def summarize(events: List[dict], since_us: Optional[int] = None, user: Optional[str] = None,
              connected: Optional[Dict[tuple, dict]] = None) -> dict:
    ev = [e for e in events if (not since_us or e["ts_us"] >= since_us) and (not user or e.get("user") == user)]
    ss = reconcile(sessions(ev), connected)
    per: Dict[str, dict] = {}
    for s in ss:
        p = per.setdefault(s["user"], {"user": s["user"], "sessions": 0, "seconds": 0, "last_start_us": 0, "ips": set()})
        p["sessions"] += 1
        p["seconds"] += s["duration_s"] or 0
        p["last_start_us"] = max(p["last_start_us"], s["start_us"])
        p["ips"].add(s["real_ip"])
    users = sorted(({**p, "ips": sorted(p["ips"])} for p in per.values()), key=lambda p: -p["last_start_us"])
    return {"sessions": ss, "users": users, "rejected": [e for e in ev if e["type"] == "REJECTED"][-200:],
            "first_event_us": events[0]["ts_us"] if events else None}


def to_csv(ss: List[dict]) -> str:
    iso = lambda us: datetime.fromtimestamp(us / 1e6, tz=timezone.utc).isoformat() if us else ""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["usuario", "ip_publico", "ip_vpn", "inicio_utc", "fim_utc", "duracao_s", "motivo_fim", "status"])
    for s in ss:
        w.writerow([s["user"], s["real_ip"], s.get("vpn_ip") or "", iso(s["start_us"]), iso(s.get("end_us")), s.get("duration_s") or "",
                    s.get("end_reason") or "", "aberta" if s.get("open") else ("fim nao registrado" if s.get("end_unknown") else "encerrada")])
    return buf.getvalue()
