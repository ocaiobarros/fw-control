"""Motor de drift: O QUE mudou, QUEM provavelmente mudou, se era ESPERADO, e quantas vezes (deduplicado).

Entrada: texto canônico de `nft -s list ruleset` (sem contadores). Sem efeitos no host.
Classificação:
  EXPECTED_CHANGE    — só mudaram tabelas de gerenciadores que reescrevem em runtime (tailscaled, fail2ban) e o serviço está ativo
  UNEXPECTED_CHANGE  — mudaram tabelas de gerenciador conhecido porém estático (scripts, produto): alguém reexecutou/alterou
  UNKNOWN_ORIGIN     — tabela sem dono identificável ou sem texto anterior para comparar
Somente UNEXPECTED_CHANGE/UNKNOWN_ORIGIN geram incidente `config.drift`.
"""
from __future__ import annotations

import hashlib
import re
from typing import Dict, List, Optional, Tuple

from .importer import OWNER_RULES

# Gerenciadores que, por desenho, reescrevem suas tabelas em runtime (evidência: comportamento documentado + unit ativa).
DYNAMIC = {"tailscaled (iptables-nft)": "tailscaled.service", "fail2ban": "fail2ban.service"}
MAX_DIFF_LINES = 200


def parse_objects(text: str) -> Dict[str, List[str]]:
    """{'ip mooo_input/input': [regra, ...], 'ip mooo_input/@set x': [...]} preservando a ordem das regras."""
    objs: Dict[str, List[str]] = {}
    table = chain = None
    depth = 0
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        m = re.match(r"^table\s+(\w+)\s+(\S+)\s*\{", line)
        if m:
            table, chain, depth = f"{m.group(1)} {m.group(2)}", None, 1
            objs.setdefault(f"{table}/", [])
            continue
        m = re.match(r"^(chain|set|map)\s+(\S+)\s*\{", line)
        if m and table:
            chain = f"{table}/{'' if m.group(1) == 'chain' else '@' + m.group(1) + ' '}{m.group(2)}"
            objs.setdefault(chain, [])
            depth = 2
            continue
        if line == "}":
            if depth == 2:
                chain, depth = None, 1
            else:
                table, depth = None, 0
            continue
        if chain:
            objs[chain].append(line)
    return objs


def routes_text(routes: List[dict]) -> str:
    """Rotas observadas em texto canônico estilo nft (tabela 'route <id>') para reutilizar o mesmo diff."""
    by: Dict[str, List[str]] = {}
    for r in routes or []:
        t = str(r.get("table", "main"))
        by.setdefault(t, []).append(" ".join(str(x) for x in (r.get("dst"), "via", r.get("gateway") or "-", "dev", r.get("dev") or "-",
                                                                  "proto", r.get("protocol") or "-", "metric", r.get("metric") if r.get("metric") is not None else "-")))
    out = []
    for t in sorted(by):
        out.append(f"table route {t} {{\n\tchain routes {{\n" + "\n".join("\t\t" + l for l in sorted(by[t])) + "\n\t}\n}")
    return "\n".join(out) + "\n"


def owner_of(table_key: str, chains: List[str]) -> Tuple[str, str]:
    fam, name = table_key.split()[0], table_key.split()[1]
    if fam == "route":
        return ("APPLICATION", "tailscaled (iptables-nft)") if name == "52" else ("KERNEL", "kernel/dhcp/scripts")
    for pred, owner, mgr in OWNER_RULES:
        if pred(fam, name, chains):
            return owner, mgr
    return "UNKNOWN", "unknown"


def _chains(objs: Dict[str, List[str]], table: str) -> List[str]:
    return [k.split("/", 1)[1] for k in objs if k.startswith(table + "/") and k.split("/", 1)[1] and not k.split("/", 1)[1].startswith("@")]


def diff_objects(before: Dict[str, List[str]], after: Dict[str, List[str]]) -> Dict[str, list]:
    added_chains = sorted(set(after) - set(before))
    removed_chains = sorted(set(before) - set(after))
    added, removed, reordered = [], [], []
    for k in sorted(set(before) & set(after)):
        b, a = before[k], after[k]
        if b == a:
            continue
        if sorted(b) == sorted(a):
            reordered.append(k)
            continue
        for r in a:
            if r not in b:
                added.append({"object": k, "rule": r})
        for r in b:
            if r not in a:
                removed.append({"object": k, "rule": r})
    return {"added_objects": added_chains, "removed_objects": removed_chains, "added_rules": added[:MAX_DIFF_LINES],
            "removed_rules": removed[:MAX_DIFF_LINES], "reordered_objects": reordered}


def changed_tables(d: Dict[str, list]) -> List[str]:
    keys = d["added_objects"] + d["removed_objects"] + d["reordered_objects"] + [x["object"] for x in d["added_rules"] + d["removed_rules"]]
    return sorted({k.split("/")[0] for k in keys})


def classify(d: Optional[Dict[str, list]], services: Dict[str, str], objs: Optional[Dict[str, List[str]]] = None) -> Dict[str, object]:
    if d is None:
        return {"classification": "UNKNOWN_ORIGIN", "managers": [], "tables": [], "reason": "sem texto anterior para comparar (baseline guardava só hash)"}
    tables = changed_tables(d)
    mgrs = sorted({owner_of(t, _chains(objs or {}, t))[1] for t in tables})
    if not tables:
        return {"classification": "EXPECTED_CHANGE", "managers": [], "tables": [], "reason": "sem diferença de objetos"}
    if any(m == "unknown" or m.startswith("iptables-nft (unknown") for m in mgrs):
        return {"classification": "UNKNOWN_ORIGIN", "managers": mgrs, "tables": tables, "reason": "tabela sem gerenciador identificável"}
    if all(m in DYNAMIC and services.get(DYNAMIC[m]) == "active" for m in mgrs):
        return {"classification": "EXPECTED_CHANGE", "managers": mgrs, "tables": tables,
                "reason": "gerenciador dinâmico ativo reescreve suas próprias tabelas em runtime"}
    return {"classification": "UNEXPECTED_CHANGE", "managers": mgrs, "tables": tables,
            "reason": "tabela de gerenciador estático mudou fora de uma mudança registrada"}


def signature(cls: str, d: Optional[Dict[str, list]], after_hash: str) -> str:
    if d is None:
        basis = f"{cls}|nodiff|{after_hash}"
    else:
        basis = cls + "|" + "|".join(sorted(f"+{x['object']}:{x['rule']}" for x in d["added_rules"]) + sorted(f"-{x['object']}:{x['rule']}" for x in d["removed_rules"])
                                     + sorted("~" + x for x in d["reordered_objects"]) + sorted("+o" + x for x in d["added_objects"]) + sorted("-o" + x for x in d["removed_objects"]))
    return hashlib.sha1(basis.encode()).hexdigest()[:16]


class DriftTracker:
    """Estado persistível: baseline (hash+texto), último texto e grupos deduplicados por assinatura."""

    def __init__(self, state: Optional[dict] = None, scope: str = "ruleset"):
        st = state or {}
        self.scope = scope
        self.baseline_hash: Optional[str] = st.get("baseline_hash")
        self.baseline_text: Optional[str] = st.get("baseline_text")
        self.last_hash: Optional[str] = st.get("last_hash")
        self.last_text: Optional[str] = st.get("last_text")
        self.groups: Dict[str, dict] = st.get("groups", {})

    def to_state(self) -> dict:
        return {"baseline_hash": self.baseline_hash, "baseline_text": self.baseline_text, "last_hash": self.last_hash,
                "last_text": self.last_text, "groups": self.groups}

    def observe(self, text: str, now: str, services: Dict[str, str]) -> List[dict]:
        """Retorna eventos NOVOS a publicar (no máximo 1 por mudança real; repetição só incrementa ocorrências)."""
        h = hashlib.sha256(text.encode()).hexdigest()
        events: List[dict] = []
        if self.baseline_hash is None:
            self.baseline_hash, self.baseline_text = h, text
        elif self.baseline_hash == h and self.baseline_text is None:
            self.baseline_text = text           # migração: baseline antigo só tinha hash; agora temos o texto
        if self.last_hash is not None and h != self.last_hash:
            before = parse_objects(self.last_text) if self.last_text is not None else None
            after = parse_objects(text)
            d = diff_objects(before, after) if before is not None else None
            c = classify(d, services, {**(before or {}), **after})
            sig = signature(str(c["classification"]), d, h)
            g = self.groups.get(sig)
            if g:
                g["occurrences"] += 1
                g["last_seen"] = now
                g["status"] = "OPEN"
            else:
                g = {"id": sig, **c, "diff": d, "before_hash": self.last_hash, "after_hash": h, "first_seen": now, "last_seen": now,
                     "occurrences": 1, "status": "OPEN", "kind": "change"}
                self.groups[sig] = g
                g["scope"] = self.scope
                if g["classification"] != "EXPECTED_CHANGE":
                    events.append({"kind": "config.drift", "data": {"scope": self.scope, **{k: g[k] for k in ("id", "classification", "managers", "tables", "reason", "before_hash", "after_hash")}}})
                else:
                    events.append({"kind": "config.change.expected", "data": {"scope": self.scope, **{k: g[k] for k in ("id", "managers", "tables")}}})
        # drift em relação à baseline aceita (estado, não evento por ciclo)
        if h != self.baseline_hash:
            key = f"baseline:{self.baseline_hash[:12]}->{h[:12]}"
            g = self.groups.get(key)
            if not g:
                before = parse_objects(self.baseline_text) if self.baseline_text is not None else None
                after = parse_objects(text)
                d = diff_objects(before, after) if before is not None else None
                c = classify(d, services, {**(before or {}), **after})
                self.groups[key] = {"id": key, "scope": self.scope, **c, "diff": d, "before_hash": self.baseline_hash, "after_hash": h, "first_seen": now,
                                    "last_seen": now, "occurrences": 1, "status": "OPEN", "kind": "baseline"}
                if c["classification"] != "EXPECTED_CHANGE":
                    events.append({"kind": "config.drift", "data": {"scope": self.scope, "id": key, "classification": c["classification"], "vs": "baseline",
                                                                    "managers": c["managers"], "tables": c["tables"], "reason": c["reason"]}})
            else:
                g["last_seen"] = now
                g["occurrences"] += 1
                g["status"] = "OPEN"
        for g in self.groups.values():   # drift resolvido: voltou à baseline
            if g["kind"] == "baseline" and g["status"] == "OPEN" and h == self.baseline_hash:
                g["status"] = "RESOLVED"
                g["resolved_at"] = now
                events.append({"kind": "config.drift.resolved", "data": {"id": g["id"]}})
        self.last_hash, self.last_text = h, text
        if len(self.groups) > 200:   # limite de memória/disco
            for k in sorted(self.groups, key=lambda k: self.groups[k]["last_seen"])[: len(self.groups) - 200]:
                del self.groups[k]
        return events

    def accept(self, expected_hash: str, by: str, reason: str, now: str) -> dict:
        """Aceita o estado ATUAL como nova baseline — só se ele ainda for exatamente o hash que o operador revisou.
        Não toca o firewall: muda apenas a referência do produto. Grupos abertos do escopo viram ACCEPTED (com autor)."""
        if self.last_hash is None or self.last_text is None:
            return {"ok": False, "error": "estado atual ainda não observado"}
        if expected_hash != self.last_hash:
            return {"ok": False, "error": "o firewall mudou depois da revisão (hash diferente); revise de novo", "current": self.last_hash}
        prev = self.baseline_hash
        self.baseline_hash, self.baseline_text = self.last_hash, self.last_text
        n = 0
        for g in self.groups.values():
            if g.get("status") == "OPEN":
                g.update({"status": "ACCEPTED", "accepted_at": now, "accepted_by": by, "accepted_reason": reason})
                n += 1
        return {"ok": True, "previous_baseline": prev, "baseline": self.baseline_hash, "groups_accepted": n}

    def state_summary(self, current_hash: str) -> dict:
        return {"state": "IN_SYNC" if current_hash == self.baseline_hash else "DRIFT_DETECTED", "current_sha256": current_hash,
                "baseline_sha256": self.baseline_hash, "baseline_has_text": self.baseline_text is not None}
