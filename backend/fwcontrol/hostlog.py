"""Logs do host (journald) — READ ONLY, limitado.

Coleta: janela curta e fixa (`journalctl --since -3min -n 2000 -o json`, campos selecionados) a cada ciclo lento.
Armazenamento: ring em 2 arquivos JSONL (≤ RING_BYTES cada) no diretório observado. Nunca o journal inteiro.
Consulta: filtros (unit, severidade, período, texto, boot) com teto de varredura (MAX_SCAN) e de tempo (QUERY_TIMEOUT_S).
"""
from __future__ import annotations

import json
import os
import time
from typing import Dict, Iterable, List, Optional

RING_BYTES = 4 << 20
MAX_SCAN = 60000
QUERY_TIMEOUT_S = 2.0
MAX_LIMIT = 500
PRIORITY = {0: "emerg", 1: "alert", 2: "crit", 3: "err", 4: "warning", 5: "notice", 6: "info", 7: "debug"}


def _msg(v) -> str:
    if isinstance(v, list):   # journald exporta bytes não-UTF8 como lista de ints
        try:
            return bytes(v).decode("utf-8", errors="replace")
        except (TypeError, ValueError):
            return ""
    return str(v or "")


def parse_journal_json(text: str) -> List[dict]:
    out = []
    for line in text.splitlines():
        try:
            e = json.loads(line)
        except json.JSONDecodeError:
            continue
        try:
            ts = int(e.get("__REALTIME_TIMESTAMP", "0"))
        except ValueError:
            continue
        unit = e.get("_SYSTEMD_UNIT") or ""
        ident = e.get("SYSLOG_IDENTIFIER") or ""
        if not unit and ident == "kernel":
            unit = "kernel"
        try:
            prio = int(e.get("PRIORITY", 6))
        except (TypeError, ValueError):
            prio = 6
        out.append({"ts_us": ts, "cursor": e.get("__CURSOR", ""), "unit": unit or ident or "?", "ident": ident, "priority": prio,
                    "boot": (e.get("_BOOT_ID") or "")[:12], "pid": e.get("_PID"), "message": _msg(e.get("MESSAGE"))[:4000]})
    return out


class HostLogRing:
    def __init__(self, directory: str):
        self.dir = directory
        self.cur = os.path.join(directory, "hostlog-0.jsonl")
        self.old = os.path.join(directory, "hostlog-1.jsonl")
        self.last_ts = 0
        self.last_cursors: set = set()
        self.last_new: list = []
        if os.path.exists(self.cur):
            for e in self._read_tail(self.cur, 200):
                self.last_ts = max(self.last_ts, e["ts_us"])
                self.last_cursors.add(e["cursor"])

    @staticmethod
    def _read_tail(path: str, n: int) -> List[dict]:
        try:
            with open(path, "rb") as f:
                f.seek(0, 2)
                size = f.tell()
                f.seek(max(0, size - 256 * 1024))
                lines = f.read().splitlines()[-n:]
            return [json.loads(l) for l in lines if l.strip().startswith(b"{")]
        except (OSError, json.JSONDecodeError):
            return []

    def ingest(self, entries: Iterable[dict]) -> int:
        new = [e for e in entries if e["ts_us"] > self.last_ts or (e["ts_us"] == self.last_ts and e["cursor"] not in self.last_cursors)]
        new = [e for e in new if e["cursor"] not in self.last_cursors]
        self.last_new = new
        if not new:
            return 0
        new.sort(key=lambda e: e["ts_us"])
        if os.path.exists(self.cur) and os.path.getsize(self.cur) > RING_BYTES:
            os.replace(self.cur, self.old)
        with open(self.cur, "a", encoding="utf-8") as f:
            for e in new:
                f.write(json.dumps(e, separators=(",", ":")) + "\n")
        self.last_ts = new[-1]["ts_us"]
        self.last_cursors = {e["cursor"] for e in new[-200:]}
        return len(new)


def _iter_newest_first(directory: str):
    for name in ("hostlog-0.jsonl", "hostlog-1.jsonl"):
        p = os.path.join(directory, name)
        if not os.path.exists(p):
            continue
        with open(p, encoding="utf-8", errors="replace") as f:
            lines = f.readlines()
        for l in reversed(lines):
            try:
                yield json.loads(l)
            except json.JSONDecodeError:
                continue


def query(directory: str, unit: Optional[str] = None, max_priority: Optional[int] = None, since_us: Optional[int] = None,
          before_us: Optional[int] = None, text: Optional[str] = None, boot: Optional[str] = None, limit: int = 200) -> Dict:
    limit = max(1, min(limit, MAX_LIMIT))
    t0 = time.monotonic()
    scanned, items, truncated = 0, [], False
    tl = text.lower()[:128] if text else None
    for e in _iter_newest_first(directory):
        scanned += 1
        if scanned > MAX_SCAN or time.monotonic() - t0 > QUERY_TIMEOUT_S:
            truncated = True
            break
        if before_us and e["ts_us"] >= before_us:
            continue
        if since_us and e["ts_us"] < since_us:
            break
        if unit and e["unit"] != unit:
            continue
        if max_priority is not None and e["priority"] > max_priority:
            continue
        if boot and e["boot"] != boot:
            continue
        if tl and tl not in e["message"].lower():
            continue
        items.append({**e, "severity": PRIORITY.get(e["priority"], str(e["priority"]))})
        if len(items) >= limit:
            break
    return {"items": items, "scanned": scanned, "truncated": truncated, "next_before_us": items[-1]["ts_us"] if len(items) >= limit else None,
            "limits": {"max_limit": MAX_LIMIT, "max_scan": MAX_SCAN, "timeout_s": QUERY_TIMEOUT_S, "ring_bytes": 2 * RING_BYTES}}


def units(directory: str, scan: int = 20000) -> List[Dict]:
    c: Dict[str, Dict] = {}
    for i, e in enumerate(_iter_newest_first(directory)):
        if i >= scan:
            break
        u = c.setdefault(e["unit"], {"unit": e["unit"], "count": 0, "errors": 0})
        u["count"] += 1
        u["errors"] += e["priority"] <= 3
    return sorted(c.values(), key=lambda x: -x["count"])
