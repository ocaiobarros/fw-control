"""Visão operacional do ruleset OBSERVADO (somente leitura).

Transforma o ImportedRuleset em linhas "humanas" (ação, proto, origem, destino, portas, interfaces, estado, contadores),
preservando a ORDEM DE AVALIAÇÃO do kernel: base chains por hook e prioridade; regras por posição na chain.
Nada é inventado: campo não compreendido -> regra OPAQUE_UNMANAGED com motivo; contador ausente -> None (N/A).
"""
from __future__ import annotations

import hashlib
from typing import Any, Dict, List, Optional

from .importer import ImportedRuleset

HOOK_SEQ = {"ingress": 0, "prerouting": 1, "input": 2, "forward": 3, "output": 4, "postrouting": 5}
PROTO_FIELDS = {"tcp_sport": "tcp", "tcp_dport": "tcp", "udp_sport": "udp", "udp_dport": "udp", "th_sport": None, "th_dport": None,
                "icmp_type": "icmp", "icmpv6_type": "icmpv6", "tcp_flags": "tcp"}
L4 = {6: "tcp", 17: "udp", 1: "icmp", 58: "icmpv6", 132: "sctp", 47: "gre", 50: "esp"}


def _fmt(v: Any) -> str:
    if isinstance(v, tuple) and len(v) == 3 and v[0] == "range":
        return f"{v[1]}-{v[2]}"
    if isinstance(v, list):
        return ",".join(_fmt(x) for x in v)
    if isinstance(v, int) and v in L4:
        return L4[v]
    return str(v)


def _with_op(op: str, v: Any) -> str:
    s = _fmt(v)
    return f"!{s}" if op == "!=" else s


def rule_id(family: str, table: str, chain: str, handle: Optional[int], position: int, syntax: str) -> str:
    """ID estável: handle do kernel quando existe; senão posição+sintaxe. Ordem (#) NÃO é identidade."""
    basis = f"{family}|{table}|{chain}|h{handle}" if handle is not None else f"{family}|{table}|{chain}|p{position}|{syntax}"
    return hashlib.sha1(basis.encode()).hexdigest()[:12]


def _kind(table: str, chain_type: Optional[str], has_nat: bool) -> str:
    if table == "raw":
        return "raw"
    if chain_type == "nat" or has_nat:
        return "nat"
    if table == "mangle" or chain_type == "route":
        return "mangle"
    return "filter"


XT_ACTIONS = {"DNAT": "DNAT", "SNAT": "SNAT", "MASQUERADE": "MASQUERADE", "REDIRECT": "REDIRECT", "REJECT": "REJECT", "LOG": "LOG"}


def _action(r) -> Dict[str, Any]:
    v = r.verdict
    stm = [next(iter(s)) for s in r.statements]
    limited = "limit" in stm
    if r.nat:
        a = r.nat.get("kind", "nat").upper()
    elif v == "accept":
        a = "ALLOW"
    elif v == "drop":
        a = "DROP"
    elif v == "reject":
        a = "REJECT"
    elif v == "return":
        a = "RETURN"
    elif v and v.startswith(("jump:", "goto:")):
        a = v.split(":")[0].upper()
    elif "log" in stm:
        a = "LOG"
    elif xt_t := next((s["xt"].get("name") for s in r.statements
                       if "xt" in s and s["xt"].get("type") == "target" and s["xt"].get("name") in XT_ACTIONS), None):
        a = XT_ACTIONS[xt_t]          # alvo iptables-nft opaco: a AÇÃO é conhecida, os parâmetros (destino) não
    elif "mangle" in stm or "xt" in stm:
        a = "MARK" if any("mangle" in s or ("xt" in s and s["xt"].get("name") in ("MARK", "CONNMARK")) for s in r.statements) else "CONTINUE"
    else:
        a = "CONTINUE"
    target = v.split(":", 1)[1] if v and ":" in v else None
    return {"action": a, "target": target, "rate_limited": limited, "logs": "log" in stm}


CHAIN_WRITERS = (("ufw-", "ufw"), ("ufw6-", "ufw"), ("ts-", "tailscaled"), ("f2b-", "fail2ban"), ("DOCKER", "docker"), ("LIBVIRT", "libvirt"),
                 ("KUBE-", "kube-proxy"), ("CILIUM", "cilium"))


def chain_manager(chain: str, table_manager: str) -> str:
    """Origem por REGRA: o prefixo da chain identifica o escritor (ufw-*, ts-*, f2b-*…); senão vale o dono da tabela."""
    for pre, mgr in CHAIN_WRITERS:
        if chain.startswith(pre):
            return f"{mgr} (chain {chain})"
    return table_manager


def origin_evidence(chain: str, t) -> str:
    for pre, mgr in CHAIN_WRITERS:
        if chain.startswith(pre):
            return f"prefixo da chain '{pre}*' é criado por {mgr}"
    return f"tabela {t.family} {t.name} → padrão de nome do gerenciador ({t.manager})"


def human_rule(t, c, r, chain_rank: int) -> Dict[str, Any]:
    src, dst, sport, dport, iif, oif, ct, other = [], [], [], [], [], [], [], []
    proto = None
    for cd in r.conds:
        f, op, val = cd.field, cd.op, cd.value
        if f in ("saddr4", "saddr6"):
            src.append(_with_op(op, val))
        elif f in ("daddr4", "daddr6"):
            dst.append(_with_op(op, val))
        elif f.endswith("_sport"):
            sport.append(_with_op(op, val))
        elif f.endswith("_dport"):
            dport.append(_with_op(op, val))
        elif f in ("iifname", "iif"):
            iif.append(_with_op(op, val))
        elif f in ("oifname", "oif"):
            oif.append(_with_op(op, val))
        elif f == "ct_state":
            ct.append(_with_op(op, val))
        elif f == "l4proto":
            proto = _with_op(op, val)
        else:
            other.append(f"{f} {op} {_fmt(val)}")
        if proto is None and f in PROTO_FIELDS and PROTO_FIELDS[f]:
            proto = PROTO_FIELDS[f]
    act = _action(r)
    cnt = r.counter or None
    nat = None
    if r.nat:
        nat = {"type": r.nat.get("kind", "").upper(), "to_addr": _fmt(r.nat["addr"]) if r.nat.get("addr") is not None else None,
               "to_port": _fmt(r.nat["port"]) if r.nat.get("port") is not None else None}
    return {
        "id": rule_id(t.family, t.name, c.name, r.handle, r.position, r.source_syntax),
        "order": r.position + 1, "chain_rank": chain_rank,
        "kind": _kind(t.name, c.type, bool(r.nat)),
        "family": t.family, "table": t.name, "chain": c.name, "hook": c.hook, "base_chain": c.hook is not None,
        "handle": r.handle,
        **act,
        "proto": proto, "src": src, "sport": sport, "dst": dst, "dport": dport, "iif": iif, "oif": oif, "ct_state": ct, "other": other,
        "nat": nat,
        "packets": cnt.get("packets") if cnt else None, "bytes": cnt.get("bytes") if cnt else None, "counter_present": cnt is not None,
        "comment": r.comment, "status": r.status, "confidence": r.confidence, "unsupported": r.unsupported,
        "manager": chain_manager(c.name, t.manager), "owner": t.owner, "raw": r.source_syntax,
        "origin_evidence": origin_evidence(c.name, t),
    }


def build(rs: ImportedRuleset) -> Dict[str, Any]:
    chains = []
    for t in rs.tables:
        for c in t.chains.values():
            chains.append((t, c))
    # ordem de avaliação: base chains por (hook, prio); chains regulares (alvos de jump) depois, por tabela/nome
    def key(tc):
        t, c = tc
        if c.hook is None:
            return (1, 99, 0, t.family, t.name, c.name)
        return (0, HOOK_SEQ.get(c.hook, 9), c.prio if c.prio is not None else 0, t.family, t.name, c.name)
    chains.sort(key=key)
    out_chains, rules = [], []
    jump_refs: Dict[str, List[str]] = {}
    for rank, (t, c) in enumerate(chains):
        out_chains.append({"rank": rank, "family": t.family, "table": t.name, "chain": c.name, "hook": c.hook, "type": c.type,
                           "prio": c.prio, "policy": c.policy, "manager": t.manager, "owner": t.owner, "rules": len(c.rules),
                           "kind": _kind(t.name, c.type, False)})
        for r in c.rules:
            h = human_rule(t, c, r, rank)
            rules.append(h)
            if h["target"]:
                jump_refs.setdefault(f"{t.family}/{t.name}/{h['target']}", []).append(h["id"])
    for ch in out_chains:
        ch["referenced_by"] = jump_refs.get(f"{ch['family']}/{ch['table']}/{ch['chain']}", [])
    policies = []
    for hook in ("input", "forward", "output"):
        base = [c for c in out_chains if c["hook"] == hook and c["type"] == "filter"]
        if not base:
            # sem base chain filter no hook: o kernel não filtra -> aceite implícito (fato do netfilter, não suposição)
            policies.append({"hook": hook, "effective": "ACCEPT", "implicit": True, "chains": []})
            continue
        # netfilter: drop em QUALQUER base chain do hook é final; accept segue para a próxima base chain
        eff = "DROP" if any((c["policy"] or "accept") == "drop" for c in base) else "ACCEPT"
        policies.append({"hook": hook, "effective": eff, "implicit": False,
                         "chains": [{k: c[k] for k in ("family", "table", "chain", "prio", "policy", "manager")} for c in base]})
    sets = []
    for t in rs.tables:
        for name, s in t.sets.items():
            el = s.get("elem") or []
            sets.append({"family": t.family, "table": t.name, "name": name, "type": s.get("type"), "flags": s.get("flags", []),
                         "timeout": s.get("timeout"), "elements": [_fmt(e if not isinstance(e, dict) else e.get("elem", {}).get("val", e)) for e in el][:5000],
                         "count": len(el), "manager": t.manager})
    ifaces = sorted({n for r in rules for x in r["iif"] + r["oif"] for n in str(x).lstrip("!").split(",") if n})
    return {"chains": out_chains, "rules": rules, "policies": policies, "sets": sets, "interfaces": ifaces,
            "summary": {**rs.summary(), "raw_tables": sum(1 for t in rs.tables if t.name == "raw")}}
