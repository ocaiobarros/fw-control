"""Canonical model -> nftables script renderer.

Output replaces ONE product-owned table atomically:
    table inet <name>            # ensure it exists
    delete table inet <name>     # drop old content
    table inet <name> { ... }    # full new definition
all inside a single `nft -f` transaction. Never `flush ruleset`.
"""
from __future__ import annotations

import ipaddress
import itertools
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from .model import SELF_ZONE, AddressObject, ConfigDocument, FirewallPolicy, NatRule, ServiceObject

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
ICMPV6_ERRORS = ["destination-unreachable", "packet-too-big", "time-exceeded", "parameter-problem"]
ICMPV6_ND = ["nd-router-solicit", "nd-router-advert", "nd-neighbor-solicit", "nd-neighbor-advert"]
ICMPV6_MLD = ["mld-listener-query", "mld-listener-report", "mld-listener-done", "mld2-listener-report"]
ICMPV4_ERRORS = ["destination-unreachable", "time-exceeded", "parameter-problem"]


def tag(obj_id: str) -> str:
    return "fwc:" + obj_id.replace("-", "")[:12]


def q(s: str) -> str:
    """Quote a string for nft; strips characters that could break out of the literal."""
    return '"' + "".join(ch for ch in s if ch.isprintable() and ch not in '"\\;{}')[:100] + '"'


def nset(items: List[str]) -> str:
    items = list(dict.fromkeys(items))
    return items[0] if len(items) == 1 else "{ " + ", ".join(items) + " }"


MAX_RENDERED_RULES = 20000


class RenderTooLarge(ValueError):
    pass


@dataclass
class Compiled:
    text: str
    tags: Dict[str, str] = field(default_factory=dict)       # tag -> object id
    warnings: List[str] = field(default_factory=list)
    rule_count: int = 0


class Compiler:
    def __init__(self, doc: ConfigDocument, table: str = "fwcontrol"):
        if not table.replace("_", "").isalnum():
            raise ValueError("bad table name")
        self.doc, self.table = doc, table
        self.sets: Dict[str, str] = {}
        self.out = Compiled(text="")
        self._count = 0

    # ------------------------------------------------------------ helpers
    def ifaces(self, zones: List[str]) -> Optional[List[List[str]]]:
        """Return alternatives of interface lists (wildcards split into their own alternative)."""
        if not zones:
            return None
        plain, wild = [], []
        for zn in zones:
            z = self.doc.zone_by_name(zn)
            if z is None:
                raise KeyError(f"unknown zone {zn}")
            for i in z.interfaces:
                (wild if i.endswith("*") else plain).append(i)
        alts = ([plain] if plain else []) + [[w] for w in wild]
        if not alts:
            return [[]]  # zone without interfaces: matches nothing
        return alts

    def addr_alts(self, ids: List[str], fam: int) -> Optional[List[str]]:
        """Alternatives of nft right-hand sides for one family; None=any, []=no match in this family."""
        if not ids:
            return None
        objs = self.doc.resolve_addrs(ids)
        static, alts = [], []
        for o in objs:
            nets = o.static_networks()
            if nets is None:
                setname = f"dyn{fam}_" + "".join(ch for ch in o.id if ch.isalnum())[:12]
                self.sets[setname] = "ipv4_addr" if fam == 4 else "ipv6_addr"
                self.out.warnings.append(f"{o.kind} object {o.name!r} renders as set @{setname} (filled by resolver)")
                alts.append("@" + setname)
            else:
                static += [str(n) if n.prefixlen != n.max_prefixlen else str(n.network_address)
                           for n in nets if n.version == fam]
        if static:
            alts.insert(0, nset(static))
        return alts

    def svc_matches(self, svc: Optional[ServiceObject]) -> List[str]:
        if svc is None:
            return [""]
        p = svc.protocol
        if p in ("TCP", "UDP"):
            l = p.lower()
            m = []
            if svc.src_ports:
                m.append(f"{l} sport {nset([r.render() for r in svc.src_ports])}")
            if svc.ports:
                m.append(f"{l} dport {nset([r.render() for r in svc.ports])}")
            return [" ".join(m) if m else f"meta l4proto {l}"]
        if p == "ICMP":
            return [f"icmp type {nset(svc.icmp_types)}" if svc.icmp_types else "meta l4proto icmp"]
        if p == "ICMPV6":
            return [f"icmpv6 type {nset(svc.icmp_types)}" if svc.icmp_types else "meta l4proto ipv6-icmp"]
        return [f"meta l4proto {svc.proto_number}"]

    @staticmethod
    def sched(p: FirewallPolicy) -> str:
        s = p.schedule
        if not s:
            return ""
        parts = []
        if s.days and len(set(s.days)) < 7:
            parts.append("meta day " + nset([q(DAYS[d]) for d in sorted(set(s.days))]))
        if (s.start, s.end) != ("00:00", "23:59"):
            parts.append(f'meta hour "{s.start}"-"{s.end}"')
        return " ".join(parts)

    # ------------------------------------------------------------ policies
    def policy_rules(self, p: FirewallPolicy) -> Dict[str, List[str]]:
        chains: Dict[str, List[str]] = {"input": [], "forward": [], "output": []}
        if not p.enabled:
            return chains
        src_self = SELF_ZONE in p.src_zones
        dst_self = SELF_ZONE in p.dst_zones
        targets = []
        if src_self:
            targets.append(("output", [], [z for z in p.dst_zones if z != SELF_ZONE]))
        else:
            if dst_self:
                targets.append(("input", p.src_zones, []))
            fwd_dst = [z for z in p.dst_zones if z != SELF_ZONE]
            if fwd_dst or not p.dst_zones:
                targets.append(("forward", p.src_zones, fwd_dst))
        svcs = self.doc.resolve_services(p.services) if p.services else [None]
        t = tag(p.id)
        self.out.tags[t] = p.id
        comment = f"comment {q(t + ' ' + p.name)}"
        for chain, szones, dzones in targets:
            iif_alts = self.ifaces(szones) if chain != "output" else None
            oif_alts = self.ifaces(dzones) if chain != "input" else None
            for svc in svcs:
                svc_fams = svc.families() if svc else {4, 6}
                fams = [None]
                if p.src_addrs or p.dst_addrs or (svc and svc.protocol in ("ICMP", "ICMPV6")):
                    fams = sorted(svc_fams)
                for fam in fams:
                    pre = "ip" if fam == 4 else "ip6"
                    s_alts = self.addr_alts(p.src_addrs, fam) if fam else None
                    d_alts = self.addr_alts(p.dst_addrs, fam) if fam else None
                    if s_alts == [] or d_alts == []:
                        continue  # nothing of this family on one side
                    for iif, oif, sa, da, sm in itertools.product(
                            iif_alts or [None], oif_alts or [None], s_alts or [None], d_alts or [None],
                            self.svc_matches(svc)):
                        if iif == [] or oif == []:
                            continue
                        m = []
                        if iif:
                            m.append(f"iifname {nset([q(i) for i in iif])}")
                        if oif:
                            m.append(f"oifname {nset([q(i) for i in oif])}")
                        if fam and not sa and not da and not sm.startswith(("icmp", "meta l4proto icmp", "meta l4proto ipv6-icmp")):
                            m.append(f"meta nfproto {'ipv4' if fam == 4 else 'ipv6'}")
                        if sa:
                            m.append(f"{pre} saddr {sa}")
                        if da:
                            m.append(f"{pre} daddr {da}")
                        if sm:
                            m.append(sm)
                        sc = self.sched(p)
                        if sc:
                            m.append(sc)
                        match = " ".join(m)
                        chains[chain] += self.verdict(p, match, svc, comment)
                        self._count += 2
                        if self._count > MAX_RENDERED_RULES:
                            raise RenderTooLarge(f"candidato geraria mais de {MAX_RENDERED_RULES} regras; simplifique objetos/zonas")
        return chains

    def verdict(self, p: FirewallPolicy, match: str, svc, comment: str) -> List[str]:
        rules = []
        lr = self.doc.settings.log_rate_per_second
        sp = (match + " ") if match else ""
        if p.log and p.action != "LOG":
            rules.append(f"{sp}limit rate {lr}/second log prefix {q(tag(p.id)[:20] + ' ' + p.action[:4] + ' ')} {comment}")
        a = p.action
        if a == "ACCEPT":
            rules.append(f"{sp}counter accept {comment}")
        elif a == "DROP":
            rules.append(f"{sp}counter drop {comment}")
        elif a == "REJECT":
            if svc is None:
                rules.append(f"{sp}meta l4proto tcp counter reject with tcp reset {comment}")
                rules.append(f"{sp}counter reject with icmpx type admin-prohibited {comment}")
            elif svc.protocol == "TCP":
                rules.append(f"{sp}counter reject with tcp reset {comment}")
            else:
                rules.append(f"{sp}counter reject with icmpx type admin-prohibited {comment}")
        elif a == "LOG":
            rules.append(f"{sp}limit rate {lr}/second log prefix {q(tag(p.id)[:20] + ' LOG ')} {comment}")
        elif a == "RATE_LIMIT":
            r = p.rate_limit
            rules.append(f"{sp}limit rate {r.rate}/{r.per} burst {r.burst} packets counter accept {comment}")
            rules.append(f"{sp}counter drop {comment}")
        return rules

    # ------------------------------------------------------------ NAT
    def nat_rules(self, n: NatRule) -> Tuple[List[str], List[str]]:
        pre, post = [], []
        if not n.enabled:
            return pre, post
        fam, ipk = n.family, ("ip" if n.family == 4 else "ip6")
        nfp = f"meta nfproto {'ipv4' if fam == 4 else 'ipv6'}"
        t = tag(n.id)
        self.out.tags[t] = n.id
        comment = f"comment {q(t + ' ' + n.name)}"
        svc = self.doc.resolve_services([n.service])[0] if n.service else None
        if svc and svc.protocol not in ("TCP", "UDP"):
            raise ValueError(f"NAT {n.name}: service must be TCP/UDP")
        sm = self.svc_matches(svc)[0] if svc else ""
        src = self.addr_alts(n.src_addrs, fam)
        dst = self.addr_alts(n.dst_addrs, fam)
        if src == [] or dst == []:
            self.out.warnings.append(f"NAT {n.name}: address objects have no IPv{fam} member; rule skipped")
            return pre, post

        def addr(side, alts):
            return f"{ipk} {side} {alts[0]}" if alts else ""

        def tgt(a, port):
            a = f"[{a}]" if fam == 6 and port else a
            return f"{a}:{port}" if port else a

        def ifm(kind, zones):
            alts = self.ifaces(zones)
            return f"{kind} {nset([q(i) for i in alts[0]])}" if alts and alts[0] else ""

        parts = lambda *xs: " ".join(x for x in xs if x)
        k = n.kind
        if k in ("MASQUERADE", "SNAT"):
            act = "masquerade" if k == "MASQUERADE" else f"snat {ipk} to {n.translate_addr}"
            post.append(parts(nfp, ifm("oifname", n.out_zones), addr("saddr", src), addr("daddr", dst), sm,
                              "counter", act, comment))
        elif k in ("DNAT", "PORT_FORWARD"):
            to = tgt(n.translate_addr, n.translate_port)
            pre.append(parts(nfp, ifm("iifname", n.in_zones), addr("saddr", src), addr("daddr", dst), sm,
                             "counter", f"dnat {ipk} to {to}", comment))
            if n.hairpin_zones:
                if not dst:
                    raise ValueError(f"NAT {n.name}: hairpin requires dst_addrs (public address)")
                pre.append(parts(nfp, ifm("iifname", n.hairpin_zones), addr("daddr", dst), sm,
                                 "counter", f"dnat {ipk} to {to}", comment))
                l4 = svc.protocol.lower() if svc else ""
                tport = n.translate_port or (svc.ports[0].render() if svc and svc.ports else None)
                pm = f"{l4} dport {tport}" if l4 and tport else ""
                post.append(parts(nfp, ifm("iifname", n.hairpin_zones), f"{ipk} daddr {n.translate_addr}", pm,
                                  "ct status dnat counter masquerade", comment))
        elif k == "REDIRECT":
            pre.append(parts(nfp, ifm("iifname", n.in_zones), addr("saddr", src), addr("daddr", dst), sm,
                             "counter", f"redirect to :{n.translate_port}", comment))
        elif k == "ONE_TO_ONE":
            pub = self.doc.resolve_addrs(n.dst_addrs)[0].value
            pre.append(parts(nfp, ifm("iifname", n.in_zones), f"{ipk} daddr {pub}", "counter",
                             f"dnat {ipk} to {n.translate_addr}", comment))
            post.append(parts(nfp, ifm("oifname", n.out_zones or n.in_zones), f"{ipk} saddr {n.translate_addr}",
                              "counter", f"snat {ipk} to {pub}", comment))
        return pre, post

    # ------------------------------------------------------------ assemble
    def compile(self) -> Compiled:
        d, s = self.doc, self.doc.settings
        chains: Dict[str, List[str]] = {"input": [], "forward": [], "output": []}
        for p in d.policies:
            for c, rs in self.policy_rules(p).items():
                chains[c] += rs
        pre, post = [], []
        for n in d.nat:
            a, b = self.nat_rules(n)
            pre += a
            post += b

        def prelude(chain):
            r = []
            if chain == "output" and s.output_default == "ACCEPT":
                return r
            r.append("ct state established,related accept")
            if s.drop_invalid:
                r.append("ct state invalid counter drop")
            if chain in ("input", "output"):
                r.append(f'{"iifname" if chain == "input" else "oifname"} "lo" accept')
            if s.icmpv6_essentials:
                r.append(f"icmpv6 type {nset(ICMPV6_ERRORS)} accept")
                if chain in ("input", "output"):
                    r.append(f"icmpv6 type {nset(ICMPV6_ND)} ip6 hoplimit 255 accept")
                    r.append(f"icmpv6 type {nset(ICMPV6_MLD)} ip6 saddr fe80::/10 accept")
            if s.icmpv4_essentials:
                r.append(f"icmp type {nset(ICMPV4_ERRORS)} accept")
            return r

        def epilogue(chain, default):
            r = []
            if default in ("DROP", "REJECT") and s.log_default_drop and chain != "output":
                r.append(f'limit rate {s.log_rate_per_second}/second log prefix "fwc:default-{chain} " ')
            if default == "REJECT":
                r.append("meta l4proto tcp counter reject with tcp reset")
                r.append("counter reject with icmpx type admin-prohibited")
            elif default == "DROP":
                r.append(f'counter comment "fwc:default-{chain}"')
            return r

        pol = {"input": s.input_default, "forward": s.forward_default, "output": s.output_default}
        L = [f"# FIREWALL CONTROL rendered ruleset — table inet {self.table}",
             f"table inet {self.table}", f"delete table inet {self.table}", f"table inet {self.table} {{"]
        for name, typ in sorted(self.sets.items()):
            L += [f"\tset {name} {{", f"\t\ttype {typ}", "\t\tflags interval", "\t}"]
        for chain, hook in (("input", "input"), ("forward", "forward"), ("output", "output")):
            base_pol = "accept" if pol[chain] == "ACCEPT" else "drop"
            L.append(f"\tchain {chain} {{")
            L.append(f"\t\ttype filter hook {hook} priority filter; policy {base_pol};")
            for r in prelude(chain) + chains[chain] + epilogue(chain, pol[chain]):
                L.append("\t\t" + r.strip())
            L.append("\t}")
        L += ["\tchain nat_prerouting {", "\t\ttype nat hook prerouting priority dstnat; policy accept;"]
        L += ["\t\t" + r for r in pre] + ["\t}"]
        L += ["\tchain nat_postrouting {", "\t\ttype nat hook postrouting priority srcnat; policy accept;"]
        L += ["\t\t" + r for r in post] + ["\t}", "}"]
        self.out.text = "\n".join(L) + "\n"
        self.out.rule_count = sum(1 for l in L if l.startswith("\t\t") and not l.strip().startswith(("type ", "flags")))
        return self.out


def render(doc: ConfigDocument, table: str = "fwcontrol") -> Compiled:
    return Compiler(doc, table).compile()
