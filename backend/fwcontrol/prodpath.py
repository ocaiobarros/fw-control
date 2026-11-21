"""Packet path explainer for the OBSERVED (production) state. Pure evaluation over a snapshot:
nft JSON + `ip -j rule` + `ip -j route show table all` + `ip -j address`. No kernel access."""
from __future__ import annotations

import ipaddress
from typing import Optional

from .importer import ImportedRuleset, evaluate

TABLE_IDS = {"local": 255, "main": 254, "default": 253}


def _tbl(v):
    return TABLE_IDS.get(str(v), v if isinstance(v, int) else int(v) if str(v).isdigit() else v)


class ObservedNet:
    def __init__(self, routes4: list, routes6: list, rules4: list, rules6: list, addrs: list):
        self.routes = {4: routes4, 6: routes6}
        self.rules = {4: rules4, 6: rules6}
        self.local = {}
        for link in addrs:
            for a in link.get("addr_info", []):
                self.local[a["local"]] = link["ifname"]

    def lookup_table(self, fam, table, dst) -> Optional[dict]:
        best, blen = None, -1
        for r in self.routes[fam]:
            if _tbl(r.get("table", "main")) != _tbl(table):
                continue
            if r.get("type") in ("broadcast", "multicast", "anycast"):
                continue
            d = r.get("dst", "default")
            net = ipaddress.ip_network("0.0.0.0/0" if fam == 4 else "::/0") if d == "default" else \
                ipaddress.ip_network(d if "/" in d else f"{d}/{32 if fam == 4 else 128}", strict=False)
            if dst in net and (net.prefixlen > blen or (net.prefixlen == blen and r.get("metric", 0) < best.get("metric", 0))):
                best, blen = r, net.prefixlen
        return best

    def route(self, fam, dst, mark=0, iif=None):
        """Walk `ip rule` like the kernel. Returns (decision, route, trace)."""
        trace = []
        for rule in sorted(self.rules[fam], key=lambda r: r.get("priority", 0)):
            if "fwmark" in rule:
                val = int(str(rule["fwmark"]), 0)
                mask = int(str(rule.get("fwmask", "0xffffffff")), 0)
                if mark is None:
                    trace.append(f"rule {rule['priority']}: fwmark desconhecido → ignorado (incerto)")
                    continue
                if (mark & mask) != val:
                    continue
            if rule.get("src", "all") not in ("all",) or rule.get("iif"):
                trace.append(f"rule {rule['priority']}: seletor não avaliado ({rule})")
                continue
            action = rule.get("action", "")
            if action == "unreachable":
                trace.append(f"rule {rule['priority']}: unreachable")
                return "UNREACHABLE", None, trace
            table = rule.get("table")
            if table is None:
                continue
            r = self.lookup_table(fam, table, dst)
            if r:
                trace.append(f"rule {rule['priority']}: lookup {table} → {r.get('dst')} dev {r.get('dev')}"
                             + (f" via {r['gateway']}" if r.get("gateway") else ""))
                if r.get("type") == "local" or _tbl(table) == 255:
                    return "LOCAL", r, trace
                if r.get("type") in ("unreachable", "blackhole", "prohibit"):
                    return r["type"].upper(), r, trace
                return "FORWARD", r, trace
            trace.append(f"rule {rule['priority']}: lookup {table} sem rota")
        return "NO_ROUTE", None, trace


def explain(rs: ImportedRuleset, net: ObservedNet, src: str, dst: str, proto: str, *, dport: int = 0,
            sport: int = 40000, in_iface: str = "", icmp_type: Optional[str] = None, ct_state: str = "new") -> dict:
    s, d = ipaddress.ip_address(src), ipaddress.ip_address(dst)
    fam = s.version
    l4 = {"TCP": "tcp", "UDP": "udp", "ICMP": "icmp", "ICMPV6": "icmpv6"}.get(proto.upper(), proto.lower())
    pkt = {"family": fam, "src": src, "dst": dst, "l4": l4, "dport": dport, "sport": sport, "icmp_type": icmp_type,
           "iif": in_iface, "oif": None, "ct_state": ct_state, "ct_status": [], "mark": 0}
    out = {"input": dict(src=src, dst=dst, proto=proto, dport=dport, in_iface=in_iface, ct_state=ct_state),
           "stages": [], "final": None, "uncertain": False, "source_of_truth": "OBSERVED (snapshot read-only)"}

    def stage(name, res):
        out["stages"].append({"stage": name, **res})
        out["uncertain"] = out["uncertain"] or res.get("uncertain", False)

    pre_f = evaluate(rs, pkt, "prerouting", "filter")
    stage("prerouting/filter", pre_f)
    if pre_f["verdict"] in ("drop", "reject"):
        out["final"] = pre_f["verdict"].upper()
        return out
    if ct_state == "new":
        pre_n = evaluate(rs, pkt, "prerouting", "nat")
        stage("prerouting/nat (DNAT)", pre_n)
        n = pre_n["nat"]
        if n and n["kind"] == "dnat":
            pkt["dst"], pkt["ct_status"] = n["addr"], ["dnat"]
            if n.get("port"):
                pkt["dport"] = n["port"]
            out["dnat"] = f"{n['addr']}" + (f":{n['port']}" if n.get("port") else "")
        elif n and n["kind"] == "redirect":
            local = next((a for a, i in net.local.items() if i == in_iface and ipaddress.ip_address(a).version == fam), None)
            pkt["dst"], pkt["ct_status"] = local or pkt["dst"], ["dnat"]
            pkt["dport"] = n.get("port", pkt["dport"])
            out["dnat"] = f"redirect → {pkt['dst']}:{pkt['dport']}"
    d = ipaddress.ip_address(pkt["dst"])
    decision, rt, rtrace = net.route(fam, d, pkt["mark"] if pkt["mark"] is not None else None, in_iface)
    if pkt["dst"] in net.local or pkt["dst"] == "255.255.255.255" or ipaddress.ip_address(pkt["dst"]).is_multicast:
        decision = "LOCAL"  # local address, limited broadcast or multicast: delivered to the input hook
    stage("routing", {"decision": decision, "route": rt, "trace": rtrace})
    if decision in ("NO_ROUTE", "UNREACHABLE", "BLACKHOLE", "PROHIBIT"):
        out["final"] = decision
        return out
    if decision == "LOCAL":
        f = evaluate(rs, pkt, "input", "filter")
        stage("input/filter", f)
        out["final"] = "ACCEPT (entregue ao firewall)" if f["verdict"] == "accept" else f["verdict"].upper()
        out["egress"] = "SELF"
        return out
    pkt["oif"] = rt.get("dev")
    out["egress"] = pkt["oif"]
    f = evaluate(rs, pkt, "forward", "filter")
    stage("forward/filter", f)
    if f["verdict"] != "accept":
        out["final"] = f["verdict"].upper()
        return out
    if ct_state == "new":
        post = evaluate(rs, pkt, "postrouting", "nat")
        stage("postrouting/nat (SNAT)", post)
        if post["nat"]:
            out["snat"] = post["nat"]["kind"] + (f" {post['nat'].get('addr')}" if post["nat"].get("addr") else "")
    out["final"] = "ACCEPT (encaminhado)"
    return out
