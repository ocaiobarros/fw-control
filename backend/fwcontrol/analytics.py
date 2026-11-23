"""AnalyticsRepository abstraction (v4 §76) + on-box SQLite short-history implementation.

ClickHouse = DEFERRED_BY_BUDGET on this appliance. Implementations must never sit in the packet path; when the
disk reserve is threatened the writer sheds load (circuit breaker) and records an INGEST_GAP instead of failing."""
from __future__ import annotations

import bisect
import ipaddress
import os
import shutil
import sqlite3
from typing import Dict, List, Optional

from . import timeutil
from .journal import Journal
from .observed import is_special


def disk_reserve_bytes(path: str) -> int:
    total = shutil.disk_usage(path).total
    return max(int(total * 0.15), 5 << 30)


def disk_ok(path: str) -> bool:
    return shutil.disk_usage(path).free > disk_reserve_bytes(path)


class AnalyticsRepository:
    name = "abstract"

    def ingest(self, journal: Journal, consumer: str = "history") -> dict: ...
    def interface_series(self, ifname: str, minutes: int = 60) -> List[dict]: ...
    def gaps(self, limit: int = 50) -> List[dict]: ...
    def status(self) -> dict: ...


class SQLiteHistory(AnalyticsRepository):
    name = "sqlite-short-history"
    RETENTION_DAYS = 7

    def __init__(self, path: str):
        self.path = path
        os.makedirs(os.path.dirname(path), mode=0o750, exist_ok=True)
        self.c = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
        self.c.execute("PRAGMA journal_mode=WAL")
        self.c.executescript("""
        CREATE TABLE IF NOT EXISTS interface_sample (ts TEXT, ifname TEXT, rx_bps REAL, tx_bps REAL, rx_pps REAL,
            tx_pps REAL, rx_drops INTEGER, tx_drops INTEGER);
        CREATE INDEX IF NOT EXISTS is_ts ON interface_sample(ifname, ts);
        CREATE TABLE IF NOT EXISTS conntrack_sample (ts TEXT, count INTEGER);
        CREATE TABLE IF NOT EXISTS config_event (ts TEXT, kind TEXT, data TEXT);
        CREATE TABLE IF NOT EXISTS ingest_gap (ts TEXT, consumer TEXT, reason TEXT);
        """)
        self.shed = False

    def ingest(self, journal: Journal, consumer: str = "history") -> dict:
        if not disk_ok(os.path.dirname(self.path)):
            self.shed = True
            self.c.execute("INSERT INTO ingest_gap VALUES (?,?,?)", (timeutil.iso(), consumer, "disk reserve: analytics shed"))
            return {"ingested": 0, "shed": True}
        self.shed = False
        recs, pos = journal.read(consumer, 5000)
        self.c.execute("BEGIN")
        for r in recs:
            k, d, ts = r["kind"], r["data"], r["ts"]
            if k == "interface.sample":
                self.c.executemany("INSERT INTO interface_sample VALUES (?,?,?,?,?,?,?,?)",
                                   [(ts, n, v["rx_bps"], v["tx_bps"], v["rx_pps"], v["tx_pps"], v["rx_drops"], v["tx_drops"])
                                    for n, v in d.items()])
            elif k == "conntrack.sample":
                self.c.execute("INSERT INTO conntrack_sample VALUES (?,?)", (ts, d.get("count")))
            elif k in ("config.drift", "config.drift.resolved", "config.change.expected", "collector.error"):
                import json
                self.c.execute("INSERT INTO config_event VALUES (?,?,?)", (ts, k, json.dumps(d)))
        for g in journal.gaps(1000):
            pass
        cutoff = timeutil.iso(timeutil.now() - __import__("datetime").timedelta(days=self.RETENTION_DAYS))
        for t in ("interface_sample", "conntrack_sample", "config_event"):
            self.c.execute(f"DELETE FROM {t} WHERE ts < ?", (cutoff,))
        self.c.execute("COMMIT")
        journal.commit(consumer, pos)
        return {"ingested": len(recs), "shed": False}

    def interface_series(self, ifname, minutes=60):
        since = timeutil.iso(timeutil.now() - __import__("datetime").timedelta(minutes=minutes))
        cur = self.c.execute("SELECT ts, rx_bps, tx_bps, rx_pps, tx_pps FROM interface_sample WHERE ifname=? AND ts>=? ORDER BY ts",
                             (ifname, since))
        return [dict(zip(("ts", "rx_bps", "tx_bps", "rx_pps", "tx_pps"), r)) for r in cur]

    RANGES = {1: 60, 6: 300, 24: 600, 168: 3600}     # horas → tamanho do balde (s): 60/72/144/168 pontos

    def traffic_history(self, hours: int, ifname=None) -> dict:
        """Série agregada por balde: média e pico de RX/TX (bps). Sem amostra no balde = ponto nulo (lacuna), nunca 0.
        'Todas' = soma das interfaces (exceto lo) por instante de coleta, igual ao gráfico ao vivo."""
        bucket = self.RANGES.get(hours)
        if bucket is None:
            raise ValueError("hours ∈ {1, 6, 24, 168}")
        now = int(timeutil.now().timestamp())
        start = now - hours * 3600
        since = timeutil.iso(timeutil.now() - __import__("datetime").timedelta(hours=hours))
        where, args = ("ifname=?", [ifname]) if ifname else ("ifname!='lo'", [])
        rows = self.c.execute(f"""SELECT CAST(strftime('%s', ts) AS INTEGER) / ? AS b, AVG(rx), AVG(tx), MAX(rx), MAX(tx), COUNT(*)
            FROM (SELECT ts, SUM(rx_bps) rx, SUM(tx_bps) tx FROM interface_sample WHERE ts >= ? AND {where} GROUP BY ts)
            GROUP BY b ORDER BY b""", [bucket, since, *args]).fetchall()
        by = {r[0]: r for r in rows}
        pts = []
        for b in range(start // bucket, now // bucket + 1):
            r = by.get(b)
            pts.append({"t": b * bucket * 1000, "rx": r and r[1], "tx": r and r[2], "rx_peak": r and r[3], "tx_peak": r and r[4],
                        "samples": r[5] if r else 0})
        oldest = self.c.execute("SELECT MIN(ts) FROM interface_sample").fetchone()[0]
        ct = self.c.execute("""SELECT CAST(strftime('%s', ts) AS INTEGER) / ? AS b, AVG(count), MAX(count) FROM conntrack_sample
            WHERE ts >= ? GROUP BY b ORDER BY b""", (bucket, since)).fetchall()
        return {"hours": hours, "bucket_s": bucket, "ifname": ifname, "points": pts, "oldest_sample": oldest,
                "conntrack": [{"t": r[0] * bucket * 1000, "avg": r[1], "peak": r[2]} for r in ct],
                "retention_days": self.RETENTION_DAYS}

    def traffic_history_all(self, hours: int) -> dict:
        """Mesma agregação de traffic_history, para TODAS as interfaces numa consulta (cards/links). Volume estimado =
        Σ(média do balde × duração do balde)/8 — estimativa a partir de taxas amostradas, rotulada como tal."""
        bucket = self.RANGES.get(hours)
        if bucket is None:
            raise ValueError("hours ∈ {1, 6, 24, 168}")
        now = int(timeutil.now().timestamp())
        start = now - hours * 3600
        since = timeutil.iso(timeutil.now() - __import__("datetime").timedelta(hours=hours))
        rows = self.c.execute("""SELECT ifname, CAST(strftime('%s', ts) AS INTEGER) / ? AS b, AVG(rx_bps), AVG(tx_bps), MAX(rx_bps), MAX(tx_bps)
            FROM interface_sample WHERE ts >= ? AND ifname != 'lo' GROUP BY ifname, b ORDER BY ifname, b""", (bucket, since)).fetchall()
        by: dict = {}
        for n, b, rx, tx, rxp, txp in rows:
            by.setdefault(n, {})[b] = (rx, tx, rxp, txp)
        out = {}
        for n, m in by.items():
            pts = [{"t": b * bucket * 1000, "rx": m[b][0] if b in m else None, "tx": m[b][1] if b in m else None}
                   for b in range(start // bucket, now // bucket + 1)]
            out[n] = {"points": pts, "rx_peak": max(v[2] or 0 for v in m.values()), "tx_peak": max(v[3] or 0 for v in m.values()),
                      "rx_bytes_est": int(sum((v[0] or 0) * bucket for v in m.values()) / 8),
                      "tx_bytes_est": int(sum((v[1] or 0) * bucket for v in m.values()) / 8),
                      "coverage": round(len(m) / max(1, len(pts)), 3)}
        return {"hours": hours, "bucket_s": bucket, "interfaces": out}

    def events(self, limit=200):
        import json
        return [{"ts": r[0], "kind": r[1], "data": json.loads(r[2])} for r in
                self.c.execute("SELECT ts, kind, data FROM config_event ORDER BY ts DESC LIMIT ?", (limit,))]

    def gaps(self, limit=50):
        return [{"ts": r[0], "consumer": r[1], "reason": r[2]} for r in
                self.c.execute("SELECT * FROM ingest_gap ORDER BY ts DESC LIMIT ?", (limit,))]

    def status(self):
        return {"backend": self.name, "retention_days": self.RETENTION_DAYS, "shed": self.shed,
                "clickhouse": "DEFERRED_BY_BUDGET", "path_free_bytes": shutil.disk_usage(os.path.dirname(self.path)).free,
                "reserve_bytes": disk_reserve_bytes(os.path.dirname(self.path))}


class AsnDataset:
    """ip2asn-combined.tsv (iptoasn.com, PDDL): start end asn country description. Operator-provided; absent = no data."""

    def __init__(self, path: str):
        self.path, self.starts, self.rows = path, [], []
        self.available = False
        if os.path.exists(path):
            with open(path, encoding="utf-8", errors="replace") as f:
                for line in f:
                    p = line.rstrip("\n").split("\t")
                    if len(p) < 5 or p[2] == "0":
                        continue
                    try:
                        s, e = int(ipaddress.ip_address(p[0])), int(ipaddress.ip_address(p[1]))
                    except ValueError:
                        continue
                    self.rows.append((s, e, int(p[2]), p[3], p[4]))
            self.rows.sort()
            self.starts = [r[0] for r in self.rows]
            self.available = bool(self.rows)

    def lookup(self, ip: str) -> Optional[dict]:
        if not self.available or is_special(ip):
            return None
        n = int(ipaddress.ip_address(ip))
        i = bisect.bisect_right(self.starts, n) - 1
        if i >= 0 and self.rows[i][0] <= n <= self.rows[i][1]:
            s, e, asn, cc, org = self.rows[i]
            return {"asn": asn, "country": cc, "org": org}
        return None
