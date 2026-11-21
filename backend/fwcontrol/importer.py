"""Read-only importer: `nft -j list ruleset` -> canonical imported model + evaluator.

* Never invents equivalence: anything not understood is OPAQUE_UNMANAGED with confidence 0.
* Tables are attributed to an owner (CUSTOM_SCRIPT, TAILSCALE, FAIL2BAN, PRODUCT, UNKNOWN).
* `evaluate()` walks hooks exactly like Netfilter: every base chain of a hook is traversed in
  priority order; a drop anywhere is final; accept only ends the current base chain.
"""
from __future__ import annotations

import ipaddress
import json
import re
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional, Tuple

OWNER_RULES = [  # (predicate on (family, table, chain_names), owner, manager)
    (lambda f, t, c: t == "fwcontrol" or t.startswith("fwcontrol_"), "PRODUCT", "FIREWALL CONTROL"),
    (lambda f, t, c: t.startswith("mooo_"), "CUSTOM_SCRIPT", "inframais-rede.service (scripts /usr/local/sbin)"),
    (lambda f, t, c: t.startswith("f2b-") or t == "fail2ban", "APPLICATION", "fail2ban"),
    (lambda f, t, c: t in ("filter", "nat", "mangle", "raw", "security") and f in ("ip", "ip6")
        and (any(n.startswith("ts-") for n in c) or t == "mangle"), "IPTABLES_NFT", "tailscaled (iptables-nft)"),
    (lambda f, t, c: t in ("filter", "nat", "mangle", "raw", "security") and f in ("ip", "ip6"), "IPTABLES_NFT", "iptables-nft (unknown writer)"),
]

HOOK_ORDER = {"prerouting": 0, "input": 1, "forward": 1, "output": 1, "postrouting": 2, "ingress": -1}
FIELD_MAP = {("meta", "iifname"): "iifname", ("meta", "oifname"): "oifname", ("meta", "l4proto"): "l4proto",
             ("meta", "iif"): "iif", ("meta", "oif"): "oif", ("meta", "nfproto"): "nfproto",
             ("meta", "mark"): "mark", ("ct", "state"): "ct_state", ("ct", "status"): "ct_status",
             ("ct", "mark"): "ct_mark"}
NONTERMINAL_XT = {"MARK", "CONNMARK", "LOG", "NFLOG", "CT", "TCPMSS", "CLASSIFY", "DSCP"}


@dataclass
class Cond:
    field: str
    op: str
    value: Any
    mask: Optional[int] = None


@dataclass
class ImportedRule:
    table: str
    family: str
    chain: str
    handle: Optional[int]
    position: int
    source_syntax: str
    conds: List[Cond] = field(default_factory=list)
    statements: List[dict] = field(default_factory=list)
    verdict: Optional[str] = None           # accept/drop/reject/return/jump:X/goto:X/None
    nat: Optional[dict] = None               # {kind, addr, port}
    comment: Optional[str] = None
    counter: Optional[dict] = None
    confidence: float = 1.0
    status: str = "MANAGED_CANDIDATE"        # or OPAQUE_UNMANAGED
    unsupported: List[str] = field(default_factory=list)
    raw: List[dict] = field(default_factory=list)


@dataclass
class ImportedChain:
    name: str
    hook: Optional[str] = None
    type: Optional[str] = None
    prio: Optional[int] = None
    policy: Optional[str] = None
    rules: List[ImportedRule] = field(default_factory=list)


@dataclass
class ImportedTable:
    family: str
    name: str
    owner: str = "UNKNOWN"
    manager: str = "unknown"
    chains: Dict[str, ImportedChain] = field(default_factory=dict)
    sets: Dict[str, Any] = field(default_factory=dict)


@dataclass
class ImportedRuleset:
    tables: List[ImportedTable] = field(default_factory=list)

    def to_dict(self):
        return {"tables": [asdict(t) for t in self.tables], "summary": self.summary()}

    def summary(self):
        rules = [r for t in self.tables for c in t.chains.values() for r in c.rules]
        owners = sorted({t.owner + ":" + t.manager for t in self.tables})
        writers = {t.manager for t in self.tables if t.owner != "PRODUCT"}
        hooks: Dict[str, set] = {}
        for t in self.tables:
            for c in t.chains.values():
                if c.hook:
                    hooks.setdefault(f"{t.family}/{c.hook}", set()).add(t.manager)
        shared = {h: sorted(m) for h, m in hooks.items() if len(m) > 1}
        return {"tables": len(self.tables), "rules": len(rules),
                "managed_candidates": sum(r.status == "MANAGED_CANDIDATE" for r in rules),
                "opaque": sum(r.status == "OPAQUE_UNMANAGED" for r in rules),
                "owners": owners,
                "ownership": "MULTIPLE_MANAGERS" if len(writers) > 1 else (next(iter(writers)) if writers else "NONE"),
                "conflict": "FIREWALL_OWNERSHIP_CONFLICT" if len(writers) > 1 else None,
                "shared_hooks": shared}


# ------------------------------------------------------------------ parsing
def _val(v):
    if isinstance(v, dict):
        if "set" in v:
            return [_val(x) for x in v["set"]]
        if "range" in v:
            return ("range", _val(v["range"][0]), _val(v["range"][1]))
        if "prefix" in v:
            return f'{v["prefix"]["addr"]}/{v["prefix"]["len"]}'
        raise ValueError(f"value {json.dumps(v)[:80]}")
    return v


def _left(l) -> Tuple[str, Optional[int]]:
    if "&" in l:
        inner, mask = l["&"]
        f, _ = _left(inner)
        if not isinstance(mask, int):
            raise ValueError("non-int mask")
        return f, mask
    if "meta" in l:
        k = ("meta", l["meta"]["key"])
    elif "ct" in l:
        k = ("ct", l["ct"]["key"])
        if "dir" in l["ct"]:
            raise ValueError("ct dir")
    elif "payload" in l:
        p = l["payload"]
        if "protocol" not in p:
            raise ValueError("raw payload")
        proto, fld = p["protocol"], p["field"]
        if proto in ("ip", "ip6") and fld in ("saddr", "daddr"):
            return f"{fld}{4 if proto == 'ip' else 6}", None
        if proto in ("tcp", "udp", "th", "udplite", "sctp") and fld in ("sport", "dport"):
            return f"{proto}_{fld}", None
        if proto in ("icmp", "icmpv6") and fld == "type":
            return f"{proto}_type", None
        if proto == "tcp" and fld == "flags":
            return "tcp_flags", None
        if proto in ("ip6",) and fld == "hoplimit":
            return "hoplimit", None
        raise ValueError(f"payload {proto}.{fld}")
    else:
        raise ValueError(f"expr {list(l)[0]}")
    if k not in FIELD_MAP:
        raise ValueError(f"{k[0]} {k[1]}")
    return FIELD_MAP[k], None


def parse(nft_json: str | dict) -> ImportedRuleset:
    data = json.loads(nft_json) if isinstance(nft_json, str) else nft_json
    items = data.get("nftables", [])
    tables: Dict[Tuple[str, str], ImportedTable] = {}
    chain_names: Dict[Tuple[str, str], List[str]] = {}
    for it in items:
        if "chain" in it:
            c = it["chain"]
            chain_names.setdefault((c["family"], c["table"]), []).append(c["name"])
    for it in items:
        if "table" in it:
            t = it["table"]
            key = (t["family"], t["name"])
            tbl = ImportedTable(t["family"], t["name"])
            for pred, owner, mgr in OWNER_RULES:
                if pred(t["family"], t["name"], chain_names.get(key, [])):
                    tbl.owner, tbl.manager = owner, mgr
                    break
            tables[key] = tbl
        elif "chain" in it:
            c = it["chain"]
            tables[(c["family"], c["table"])].chains[c["name"]] = ImportedChain(
                c["name"], c.get("hook"), c.get("type"), c.get("prio"), c.get("policy"))
        elif "set" in it or "map" in it:
            s = it.get("set") or it.get("map")
            tables[(s["family"], s["table"])].sets[s["name"]] = s
        elif "rule" in it:
            r = it["rule"]
            ch = tables[(r["family"], r["table"])].chains[r["chain"]]
            ch.rules.append(parse_rule(r, len(ch.rules)))
    return ImportedRuleset(list(tables.values()))


def parse_rule(r: dict, pos: int) -> ImportedRule:
    ir = ImportedRule(r["table"], r["family"], r["chain"], r.get("handle"), pos, "", comment=r.get("comment"), raw=r["expr"])
    for ex in r["expr"]:
        k = next(iter(ex))
        v = ex[k]
        try:
            if k == "match":
                f, mask = _left(v["left"])
                op = v["op"]
                if op not in ("==", "!=", "in"):
                    raise ValueError(f"op {op}")
                ir.conds.append(Cond(f, op, _val(v["right"]), mask))
            elif k == "counter":
                ir.counter = v if isinstance(v, dict) else None
            elif k in ("accept", "drop", "return"):
                ir.verdict = k
            elif k in ("jump", "goto"):
                ir.verdict = f"{k}:{v['target']}"
            elif k == "reject":
                ir.verdict = "reject"
            elif k == "log":
                ir.statements.append({"log": v})
            elif k == "limit":
                ir.statements.append({"limit": v})
                ir.unsupported.append("limit (rate state not evaluable offline)")
                ir.confidence = min(ir.confidence, 0.7)
            elif k in ("masquerade", "snat", "dnat", "redirect"):
                ir.nat = {"kind": k, **(v or {})}
            elif k == "mangle":
                ir.statements.append({"mangle": v})
                key = v.get("key", {})
                if "tcp option" in key:
                    pass  # MSS clamping: side effect, no verdict impact
                else:
                    ir.unsupported.append(f"mangle {json.dumps(key)[:60]}")
                    ir.confidence = min(ir.confidence, 0.5)
            elif k == "xt":
                name = v.get("name", "?")
                ir.statements.append({"xt": v})
                ir.unsupported.append(f"xt {v.get('type')} {name} (iptables-nft compat, opaque)")
                ir.confidence = 0.0
                if name == "MASQUERADE":
                    ir.nat = {"kind": "masquerade"}
            else:
                raise ValueError(f"statement {k}")
        except (ValueError, KeyError, TypeError) as e:
            ir.unsupported.append(str(e))
            ir.confidence = 0.0
    if ir.confidence < 1.0 and any(u.startswith("xt") or "statement" in u or "expr" in u or "payload" in u or "op " in u
                                   or "value" in u or u.startswith(("meta", "ct", "mangle")) for u in ir.unsupported):
        ir.status = "OPAQUE_UNMANAGED"
    ir.source_syntax = render_rule(ir)
    return ir


# ------------------------------------------------------------------ rendering (round-trip)
def _rv(v, fld=""):
    quote = fld in ("iifname", "oifname")
    def one(x):
        if isinstance(x, tuple) and x[0] == "range":
            return f"{x[1]}-{x[2]}"
        if quote:
            return f'"{x}"'
        return str(x)
    if isinstance(v, list):
        return "{ " + ", ".join(one(x) for x in v) + " }"
    return one(v)


FIELD_TEXT = {"iifname": "iifname", "oifname": "oifname", "l4proto": "meta l4proto", "iif": "iif", "oif": "oif",
              "nfproto": "meta nfproto", "mark": "meta mark", "ct_state": "ct state", "ct_status": "ct status",
              "ct_mark": "ct mark", "saddr4": "ip saddr", "daddr4": "ip daddr", "saddr6": "ip6 saddr",
              "daddr6": "ip6 daddr", "icmp_type": "icmp type", "icmpv6_type": "icmpv6 type", "tcp_flags": "tcp flags",
              "hoplimit": "ip6 hoplimit"}


def _render_cond(c: Cond) -> str:
    f = FIELD_TEXT.get(c.field) or c.field.replace("_", " ")
    if c.mask is not None:
        f += f" & 0x{c.mask:08x}"
    val = c.value
    if c.field == "ct_state" and isinstance(val, list):
        rv = ",".join(val)
    else:
        rv = _rv(val, c.field)
        if c.mask is not None and isinstance(val, int):
            rv = f"0x{val:08x}"
    return f"{f} {'!= ' if c.op == '!=' else ''}{rv}"


def render_rule(ir: ImportedRule) -> str:
    """Render preserving the original statement order (order is semantic in nftables)."""
    if ir.status == "OPAQUE_UNMANAGED" and any(u.startswith("xt") for u in ir.unsupported):
        return "# OPAQUE: " + "; ".join(ir.unsupported)
    parts, conds = [], iter(ir.conds)
    for ex in ir.raw:
        k = next(iter(ex))
        v = ex[k]
        if k == "match":
            parts.append(_render_cond(next(conds)))
        elif k == "counter":
            parts.append("counter")
        elif k == "log":
            lg = v or {}
            parts.append("log" + (f' prefix "{lg["prefix"]}"' if lg.get("prefix") else "")
                         + (f" level {lg['level']}" if lg.get("level") else ""))
        elif k == "limit":
            parts.append(f"limit rate {'over ' if v.get('inv') else ''}{v['rate']}/{v.get('per', 'second')}"
                         + (f" burst {v['burst']} packets" if v.get("burst") else ""))
        elif k == "mangle" and "tcp option" in v.get("key", {}):
            parts.append("tcp option maxseg size set rt mtu")
        elif k == "masquerade":
            parts.append("masquerade")
        elif k == "redirect":
            parts.append(f"redirect to :{v['port']}" if v and v.get("port") else "redirect")
        elif k in ("snat", "dnat"):
            parts.append(f"{k} to {v.get('addr')}" + (f":{v['port']}" if v.get("port") else ""))
        elif k in ("accept", "drop", "return"):
            parts.append(k)
        elif k in ("jump", "goto"):
            parts.append(f"{k} {v['target']}")
        elif k == "reject":
            parts.append("reject")
        else:
            parts.append(f"# UNRENDERABLE {k}")
    if ir.comment:
        parts.append(f'comment "{ir.comment}"')
    return " ".join(parts)


def render_table(t: ImportedTable) -> Tuple[str, List[str]]:
    """Render a table back to nft text. Returns (text, opaque_rule_refs). Opaque rules are emitted as comments
    so the caller can see that round-trip is impossible for this table."""
    L, opaque = [f"table {t.family} {t.name} {{"], []
    for c in t.chains.values():
        L.append(f"\tchain {c.name} {{")
        if c.hook:
            prio = c.prio if c.prio is not None else 0
            L.append(f"\t\ttype {c.type} hook {c.hook} priority {prio}; policy {c.policy or 'accept'};")
        for r in c.rules:
            if r.source_syntax.startswith("# OPAQUE"):
                opaque.append(f"{t.family}/{t.name}/{c.name}#{r.handle}")
            L.append("\t\t" + r.source_syntax)
        L.append("\t}")
    L.append("}")
    return "\n".join(L) + "\n", opaque


# ------------------------------------------------------------------ evaluation
def _ifmatch(pat, name):
    return name is not None and (pat == name or (pat.endswith("*") and name.startswith(pat[:-1])))


def _in(val, target, fld):
    """Does packet value `target` match nft right-hand `val`?"""
    vals = val if isinstance(val, list) else [val]
    for v in vals:
        if isinstance(v, tuple) and v[0] == "range":
            if isinstance(target, int) and v[1] <= target <= v[2]:
                return True
            continue
        if fld in ("iifname", "oifname"):
            if _ifmatch(v, target):
                return True
        elif fld.startswith(("saddr", "daddr")):
            try:
                if ipaddress.ip_address(target) in ipaddress.ip_network(v, strict=False):
                    return True
            except ValueError:
                pass
        elif v == target:
            return True
    return False


L4NUM = {"tcp": 6, "udp": 17, "icmp": 1, "ipv6-icmp": 58, "icmpv6": 58}


def cond_eval(c: Cond, pkt: dict) -> Optional[bool]:
    f = c.field
    if f in ("ct_state",):
        v = c.value if isinstance(c.value, list) else [c.value]
        res = pkt["ct_state"] in v
        return (not res) if c.op == "!=" else res
    if f == "ct_status":
        has = c.value in pkt.get("ct_status", [])
        return (not has) if c.op == "!=" else has
    if f == "mark":
        if pkt.get("mark") is None:
            return None
        m = pkt["mark"] & c.mask if c.mask is not None else pkt["mark"]
        res = _in(c.value, m, f)
        return (not res) if c.op == "!=" else res
    if f == "tcp_flags":
        if pkt["l4"] != "tcp":
            return False
        return pkt["ct_state"] == "new" and "syn" in (c.value if isinstance(c.value, list) else [c.value])
    if f == "l4proto":
        vals = c.value if isinstance(c.value, list) else [c.value]
        res = any(L4NUM.get(v, v) == L4NUM.get(pkt["l4"], pkt["l4"]) for v in vals)
        return (not res) if c.op == "!=" else res
    if f.endswith(("sport", "dport")):
        proto, fld = f.rsplit("_", 1)
        if proto == "th":
            if pkt["l4"] not in ("tcp", "udp", "udplite", "sctp", "dccp"):
                return False
        elif proto != pkt["l4"]:
            return False
        res = _in(c.value, pkt[fld], f)
        return (not res) if c.op == "!=" else res
    if f in ("icmp_type", "icmpv6_type"):
        want = "icmp" if f == "icmp_type" else "icmpv6"
        if pkt["l4"] != want:
            return False
        res = _in(c.value, pkt.get("icmp_type"), f)
        return (not res) if c.op == "!=" else res
    if f in ("saddr4", "daddr4", "saddr6", "daddr6"):
        if int(f[-1]) != pkt["family"]:
            return False
        res = _in(c.value, pkt["src" if f.startswith("s") else "dst"], f)
        return (not res) if c.op == "!=" else res
    if f in ("iifname", "oifname"):
        target = pkt["iif"] if f == "iifname" else pkt["oif"]
        if target is None:
            return None
        res = _in(c.value, target, f)
        return (not res) if c.op == "!=" else res
    if f == "nfproto":
        res = _in(c.value, "ipv4" if pkt["family"] == 4 else "ipv6", f)
        return (not res) if c.op == "!=" else res
    return None


def _families(fam_pkt):
    return ("ip", "inet") if fam_pkt == 4 else ("ip6", "inet")


def run_chain(rs: ImportedRuleset, t: ImportedTable, chain: ImportedChain, pkt: dict, trace: list, depth=0):
    """Returns (verdict, nat) where verdict in accept/drop/reject/None(fallthrough), nat dict or None."""
    if depth > 16:
        return "uncertain", None
    for r in chain.rules:
        results = [cond_eval(c, pkt) for c in r.conds]
        if any(x is False for x in results):
            continue
        ref = {"table": f"{t.family} {t.name}", "chain": chain.name, "handle": r.handle, "rule": r.source_syntax,
               "owner": t.manager}
        if r.status == "OPAQUE_UNMANAGED" and not r.verdict and not r.nat:
            if any("MARK" in u for u in r.unsupported):
                pkt["mark"] = None  # opaque mark change: later mark tests become uncertain
            trace.append({**ref, "result": "OPAQUE_SIDE_EFFECT", "detail": "; ".join(r.unsupported)})
            continue
        if any(x is None for x in results):
            v = r.verdict or ""
            impactful = v in ("drop", "reject") or v.startswith(("jump", "goto")) or r.nat is not None or \
                (v == "accept" and (chain.policy == "drop"))
            trace.append({**ref, "result": "UNCERTAIN" if impactful else "UNCERTAIN_NO_IMPACT",
                          "detail": "condição não avaliável offline (" +
                          ", ".join(r.unsupported or ["interface/mark desconhecido"]) + ")"})
            continue
        for st in r.statements:
            if "log" in st:
                trace.append({**ref, "result": "LOG", "detail": (st["log"] or {}).get("prefix", "")})
        if r.nat:
            trace.append({**ref, "result": r.nat["kind"].upper(), "detail": json.dumps(r.nat)})
            return "accept", r.nat
        v = r.verdict
        if v is None:
            if r.statements:
                trace.append({**ref, "result": "SIDE_EFFECT", "detail": "statement sem veredito; continua"})
            continue
        if v.startswith(("jump:", "goto:")):
            target = t.chains.get(v.split(":", 1)[1])
            trace.append({**ref, "result": v.split(":")[0].upper(), "detail": f"→ {target.name if target else '?'}"})
            if not target:
                return "uncertain", None
            res, nat = run_chain(rs, t, target, pkt, trace, depth + 1)
            if res in ("accept", "drop", "reject", "uncertain") or nat:
                return res, nat
            if v.startswith("goto:"):
                return None, None
            continue
        if v == "return":
            trace.append({**ref, "result": "RETURN", "detail": ""})
            return None, None
        trace.append({**ref, "result": v.upper(), "detail": ""})
        return v, None
    return None, None


def evaluate(rs: ImportedRuleset, pkt: dict, hook: str, kind: str = "filter") -> dict:
    """Traverse all base chains of (family, hook, type) in priority order."""
    chains = []
    for t in rs.tables:
        if t.family not in _families(pkt["family"]):
            continue
        for c in t.chains.values():
            if c.hook == hook and (c.type == kind or (kind == "filter" and c.type in ("filter", "route"))):
                chains.append((c.prio if c.prio is not None else 0, t, c))
    chains.sort(key=lambda x: x[0])
    trace, final, nat = [], "accept", None
    uncertain = False
    for prio, t, c in chains:
        sub = []
        res, n = run_chain(rs, t, c, pkt, sub)
        if res is None:
            res = c.policy or "accept"
            sub.append({"table": f"{t.family} {t.name}", "chain": c.name, "handle": None,
                        "rule": f"policy {res}", "owner": t.manager, "result": f"POLICY_{res.upper()}", "detail": ""})
        uncertain = uncertain or any(x["result"] == "UNCERTAIN" for x in sub) or res == "uncertain"
        trace.append({"base_chain": f"{t.family} {t.name} {c.name}", "priority": prio, "owner": t.manager,
                      "verdict": res, "steps": sub})
        if kind == "nat" and n:
            nat = n
            break  # first NAT binding for this hook wins
        if res in ("drop", "reject"):
            final = res
            break
    return {"hook": hook, "type": kind, "verdict": final, "nat": nat, "uncertain": uncertain, "chains": trace}
