"""Versões OBSERVADAS do firewall (ruleset sem contadores) e das rotas: uma versão por mudança real de hash.

Gravado pelo coletor (único escritor) em observed/versions/<escopo>/: um arquivo .txt.gz por versão + index.json.
Limites: MAX_VERSIONS por escopo e MAX_BYTES no total (as mais antigas saem primeiro; a baseline aceita é preservada).
Nada aqui altera o host; é só memória do que foi observado.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import os
from typing import List, Optional

MAX_VERSIONS = 200
MAX_BYTES = 30 << 20


def _rule_count(text: str) -> int:
    from .drift import parse_objects
    return sum(len(v) for k, v in parse_objects(text).items() if "/@" not in k)


class VersionStore:
    def __init__(self, base_dir: str, scope: str):
        if scope not in ("ruleset", "routing"):
            raise ValueError("scope")
        self.scope = scope
        self.dir = os.path.join(base_dir, "versions", scope)
        self.index_path = os.path.join(self.dir, "index.json")

    def index(self) -> List[dict]:
        try:
            with open(self.index_path) as f:
                return json.load(f)
        except (OSError, json.JSONDecodeError):
            return []

    def _write_index(self, idx: List[dict]):
        tmp = self.index_path + ".tmp"
        with open(tmp, "w") as f:
            json.dump(idx, f)
        os.replace(tmp, self.index_path)

    def save(self, text: str, ts: str, note: Optional[str] = None, protect: Optional[str] = None) -> Optional[dict]:
        """Grava se o hash difere da última versão. `protect` = hash que não pode ser podado (baseline)."""
        h = hashlib.sha256(text.encode()).hexdigest()
        idx = self.index()
        if idx and idx[-1]["hash"] == h:
            return None
        os.makedirs(self.dir, mode=0o750, exist_ok=True)
        name = f"{ts.replace(':', '').replace('-', '')[:15]}_{h[:12]}.txt.gz"
        p = os.path.join(self.dir, name)
        with gzip.open(p + ".tmp", "wt", encoding="utf-8") as f:
            f.write(text)
        os.replace(p + ".tmp", p)
        entry = {"ts": ts, "hash": h, "file": name, "bytes": os.path.getsize(p), "lines": text.count("\n"),
                 "rules": _rule_count(text), "note": note}
        idx.append(entry)
        while len(idx) > MAX_VERSIONS or sum(e["bytes"] for e in idx) > MAX_BYTES:
            victim = next((e for e in idx[:-1] if e["hash"] != protect), None)
            if victim is None:
                break
            idx.remove(victim)
            try:
                os.remove(os.path.join(self.dir, victim["file"]))
            except OSError:
                pass
        self._write_index(idx)
        return entry

    def load(self, h: str) -> Optional[str]:
        e = next((e for e in self.index() if e["hash"] == h), None)
        if not e:
            return None
        with gzip.open(os.path.join(self.dir, e["file"]), "rt", encoding="utf-8") as f:
            return f.read()
