"""Bounded, segmented, durable event journal with per-consumer cursors and gap accounting.

- append() never blocks on consumers; when the hard cap is hit the OLDEST segment is dropped and every consumer
  whose cursor pointed into it gets a GAP record (never silently "zero traffic").
- Disk usage is accounted by allocated blocks (st_blocks), not logical size.
- pressure: NORMAL < 70% <= ELEVATED < 90% <= CRITICAL of the hard cap.
"""
from __future__ import annotations

import json
import os
import threading
from typing import Iterator, List, Optional, Tuple

from . import timeutil


class Journal:
    def __init__(self, directory: str, segment_bytes: int = 16 << 20, hard_cap_bytes: int = 512 << 20):
        self.dir, self.seg_bytes, self.cap = directory, segment_bytes, hard_cap_bytes
        os.makedirs(directory, mode=0o750, exist_ok=True)
        self.lock = threading.Lock()
        self.paused = False
        segs = self.segments()
        self.cur = segs[-1] if segs else 1
        self._cursors_path = os.path.join(directory, "cursors.json")
        self._gaps_path = os.path.join(directory, "gaps.jsonl")

    # ---------------- segments
    def segments(self) -> List[int]:
        return sorted(int(f[4:10]) for f in os.listdir(self.dir) if f.startswith("seg-") and f.endswith(".jsonl"))

    def _path(self, n):
        return os.path.join(self.dir, f"seg-{n:06d}.jsonl")

    def allocated_bytes(self) -> int:
        tot = 0
        for n in self.segments():
            try:
                tot += os.stat(self._path(n)).st_blocks * 512
            except FileNotFoundError:
                pass
        return tot

    def pressure(self) -> str:
        r = self.allocated_bytes() / self.cap
        return "CRITICAL" if r >= 0.9 else "ELEVATED" if r >= 0.7 else "NORMAL"

    # ---------------- write
    def append(self, kind: str, data: dict) -> bool:
        if self.paused:
            return False
        rec = json.dumps({"ts": timeutil.iso(), "kind": kind, "data": data}, separators=(",", ":"), default=str) + "\n"
        with self.lock:
            p = self._path(self.cur)
            if os.path.exists(p) and os.path.getsize(p) + len(rec) > self.seg_bytes:
                self.cur += 1
                p = self._path(self.cur)
            with open(p, "a") as f:
                f.write(rec)
            self._enforce_cap()
        return True

    def _enforce_cap(self):
        while self.allocated_bytes() > self.cap and len(self.segments()) > 1:
            oldest = self.segments()[0]
            cursors = self.cursors()
            for name, (seg, off) in cursors.items():
                if seg <= oldest:
                    self.record_gap(name, f"segment {oldest} dropped by hard cap before consumption")
                    cursors[name] = (oldest + 1, 0)
            self._save_cursors(cursors)
            os.unlink(self._path(oldest))

    # ---------------- consumers
    def cursors(self) -> dict:
        try:
            with open(self._cursors_path) as f:
                return {k: tuple(v) for k, v in json.load(f).items()}
        except (FileNotFoundError, json.JSONDecodeError):
            return {}

    def _save_cursors(self, c):
        tmp = self._cursors_path + ".tmp"
        with open(tmp, "w") as f:
            json.dump(c, f)
        os.replace(tmp, self._cursors_path)

    def record_gap(self, consumer: str, reason: str):
        with open(self._gaps_path, "a") as f:
            f.write(json.dumps({"ts": timeutil.iso(), "consumer": consumer, "reason": reason}) + "\n")

    def gaps(self, limit=100) -> list:
        try:
            with open(self._gaps_path) as f:
                return [json.loads(l) for l in f.readlines()[-limit:]]
        except FileNotFoundError:
            return []

    def read(self, consumer: str, max_records: int = 1000) -> Tuple[list, Tuple[int, int]]:
        segs = self.segments()
        if not segs:
            return [], (1, 0)
        seg, off = self.cursors().get(consumer, (segs[0], 0))
        if seg < segs[0]:
            self.record_gap(consumer, f"cursor at {seg} older than first segment {segs[0]}")
            seg, off = segs[0], 0
        out = []
        while len(out) < max_records and seg <= segs[-1]:
            p = self._path(seg)
            if not os.path.exists(p):
                seg, off = seg + 1, 0
                continue
            with open(p) as f:
                f.seek(off)
                while len(out) < max_records:
                    line = f.readline()
                    if not line or not line.endswith("\n"):
                        break
                    off = f.tell()
                    try:
                        out.append(json.loads(line))
                    except json.JSONDecodeError:
                        self.record_gap(consumer, f"corrupt record in segment {seg}")
            if len(out) < max_records and seg < segs[-1]:
                seg, off = seg + 1, 0
            else:
                break
        return out, (seg, off)

    def commit(self, consumer: str, position: Tuple[int, int]):
        with self.lock:
            c = self.cursors()
            c[consumer] = position
            self._save_cursors(c)

    def status(self) -> dict:
        return {"segments": len(self.segments()), "allocated_bytes": self.allocated_bytes(), "hard_cap_bytes": self.cap,
                "pressure": self.pressure(), "paused": self.paused, "cursors": self.cursors(), "recent_gaps": self.gaps(10)}
