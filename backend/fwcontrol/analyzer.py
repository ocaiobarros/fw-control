"""Validation engine + rule analyzer (no kernel access)."""
from __future__ import annotations

import ipaddress
import shutil
import subprocess
import tempfile
from dataclasses import asdict, dataclass, field
from typing import Dict, List, Optional, Set

from .model import SELF_ZONE, TERMINAL_ACTIONS, ConfigDocument, FirewallPolicy, ServiceObject

SEVERITIES = ("ERROR", "WARNING", "INFO")


@dataclass
class Finding:
    severity: str
    code: str
    message: str
    object_id: Optional[str] = None
    related: List[str] = field(default_factory=list)


@dataclass
class ValidationReport:
    findings: List[Finding] = field(default_factory=list)
    syntax: str = "NOT_RUN"   # PASS / FAIL / NOT_RUN
    syntax_output: str = ""

    @property
    def ok(self) -> bool:
        return self.syntax != "FAIL" and not any(f.severity == "ERROR" for f in self.findings)

    def add(self, sev, code, msg, oid=None, related=None):
        self.findings.append(Finding(sev, code, msg, oid, related or []))

    def to_dict(self):
        return {"ok": self.ok, "syntax": self.syntax, "syntax_output": self.syntax_output,
                "counts": {s: sum(1 for f in self.findings if f.severity == s) for s in SEVERITIES},
                "findings": [asdict(f) for f in self.findings]}


# ------------------------------------------------------------------ match-space abstraction
ANY = None  # dimension unconstrained


@dataclass
class MatchSpace:
    src_zones: Optional[Set[str]]
    dst_zones: Optional[Set[str]]
    src: Optional[list]     # list of networks, or list containing ("DYN", id)
    dst: Optional[list]
    svc: Optional[list]     # list of (proto, (start,end)|None, icmp_type|None, protonum|None)
    sched: Optional[str]


def _addr_space(doc, ids):
    if not ids:
        return ANY
    out = []
    for o in doc.resolve_addrs(ids):
        nets = o.static_networks()
        out += nets if nets is not None else [("DYN", o.id)]
    return out


def _svc_space(doc, ids):
    if not ids:
        return ANY
    out = []
    for s in doc.resolve_services(ids):
        if s.protocol in ("TCP", "UDP"):
            if s.src_ports:
                out.append((s.protocol, "SRCPORT", s.id, None))
            else:
                out += [(s.protocol, (r.start, r.end), None, None) for r in s.ports] or [(s.protocol, (0, 65535), None, None)]
        elif s.protocol in ("ICMP", "ICMPV6"):
            out += [(s.protocol, None, t, None) for t in s.icmp_types] or [(s.protocol, None, "*", None)]
        else:
            out.append(("PROTO", None, None, s.proto_number))
    return out


def space(doc, p: FirewallPolicy) -> MatchSpace:
    sched = p.schedule.json() if p.schedule else None
    return MatchSpace(set(p.src_zones) or ANY, set(p.dst_zones) or ANY, _addr_space(doc, p.src_addrs),
                      _addr_space(doc, p.dst_addrs), _svc_space(doc, p.services), sched)


def _addr_item_covered(a_items, item):
    if isinstance(item, tuple):
        return item in a_items
    return any(not isinstance(x, tuple) and x.version == item.version and item.subnet_of(x) for x in a_items)


def _addr_cover(a, b):
    if a is ANY:
        return True
    if b is ANY:
        return False
    return all(_addr_item_covered(a, i) for i in b)


def _svc_item_covered(a_items, it):
    proto, rng, icmp, num = it
    for ap, arng, aicmp, anum in a_items:
        if ap != proto:
            continue
        if proto in ("TCP", "UDP"):
            if arng == "SRCPORT" or rng == "SRCPORT":
                if (ap, arng, aicmp) == (proto, rng, icmp):
                    return True
                continue
            if arng[0] <= rng[0] and rng[1] <= arng[1]:
                return True
        elif proto in ("ICMP", "ICMPV6"):
            if aicmp == "*" or aicmp == icmp:
                return True
        elif anum == num:
            return True
    return False


def _svc_cover(a, b):
    if a is ANY:
        return True
    if b is ANY:
        return False
    return all(_svc_item_covered(a, i) for i in b)


def covers(a: MatchSpace, b: MatchSpace) -> bool:
    za = a.src_zones is ANY or (b.src_zones is not ANY and b.src_zones <= a.src_zones)
    zb = a.dst_zones is ANY or (b.dst_zones is not ANY and b.dst_zones <= a.dst_zones)
    # empty dst_zones (ANY) does not include SELF in rendering; keep that semantic
    if a.dst_zones is ANY and b.dst_zones is not ANY and SELF_ZONE in b.dst_zones:
        zb = False
    if a.src_zones is ANY and b.src_zones is not ANY and SELF_ZONE in b.src_zones:
        za = False
    sched_ok = a.sched is None or a.sched == b.sched
    return za and zb and sched_ok and _addr_cover(a.src, b.src) and _addr_cover(a.dst, b.dst) and _svc_cover(a.svc, b.svc)


def _overlap_dim(a, b, kind):
    if a is ANY or b is ANY:
        return True
    if kind == "zone":
        return bool(a & b)
    if kind == "addr":
        for x in a:
            for y in b:
                if isinstance(x, tuple) or isinstance(y, tuple):
                    return True  # dynamic: unknown -> assume overlap
                if x.version == y.version and x.overlaps(y):
                    return True
        return False
    if kind == "svc":
        for x in a:
            for y in b:
                if x[0] != y[0]:
                    continue
                if x[0] in ("TCP", "UDP"):
                    if "SRCPORT" in (x[1], y[1]) or (x[1][0] <= y[1][1] and y[1][0] <= x[1][1]):
                        return True
                elif x[0] in ("ICMP", "ICMPV6"):
                    if "*" in (x[2], y[2]) or x[2] == y[2]:
                        return True
                elif x[3] == y[3]:
                    return True
        return False


def overlaps(a: MatchSpace, b: MatchSpace) -> bool:
    return (_overlap_dim(a.src_zones, b.src_zones, "zone") and _overlap_dim(a.dst_zones, b.dst_zones, "zone") and
            _overlap_dim(a.src, b.src, "addr") and _overlap_dim(a.dst, b.dst, "addr") and
            _overlap_dim(a.svc, b.svc, "svc"))


# ------------------------------------------------------------------ validation
def validate(doc: ConfigDocument, syntax_check: bool = False, rendered: Optional[str] = None) -> ValidationReport:
    r = ValidationReport()
    zone_names = {z.name for z in doc.zones}

    # --- zone / interface validation
    seen_if: Dict[str, str] = {}
    for z in doc.zones:
        if not z.interfaces:
            r.add("WARNING", "ZONE_EMPTY", f"Zona {z.name} não tem interfaces; políticas que a usam nunca casam.", z.id)
        for i in z.interfaces:
            if i in seen_if:
                r.add("ERROR", "IFACE_MULTI_ZONE", f"Interface {i} pertence a {seen_if[i]} e {z.name}.", z.id)
            seen_if[i] = z.name
        if z.antispoof == "STRICT":
            routed_ifaces = {rt.dev for rt in doc.routes if rt.dst == "default"}
            if set(z.interfaces) & routed_ifaces or len(routed_ifaces) > 1:
                r.add("WARNING", "ANTISPOOF_STRICT_MULTIHOMED",
                      f"Zona {z.name}: STRICT (RFC 3704) em interface com rota default/multihoming pode descartar "
                      f"tráfego assimétrico legítimo. Use LOOSE ou POLICY_BASED.", z.id)

    # --- references
    def chk_zones(obj, zs, field_):
        for zn in zs:
            if zn != SELF_ZONE and zn not in zone_names:
                r.add("ERROR", "UNKNOWN_ZONE", f"{obj.name}: zona {zn!r} inexistente em {field_}.", obj.id)

    def chk_refs(obj, fn, ids, label):
        try:
            fn(ids)
        except KeyError as e:
            r.add("ERROR", "DANGLING_REF", f"{obj.name}: {label} referencia objeto inexistente ({e}).", obj.id)
            return False
        return True

    good = []
    for p in doc.policies:
        chk_zones(p, p.src_zones, "src_zones")
        chk_zones(p, p.dst_zones, "dst_zones")
        ok = all([chk_refs(p, doc.resolve_addrs, p.src_addrs, "origem"),
                  chk_refs(p, doc.resolve_addrs, p.dst_addrs, "destino"),
                  chk_refs(p, doc.resolve_services, p.services, "serviços")])
        if SELF_ZONE in p.src_zones and SELF_ZONE in p.dst_zones:
            r.add("ERROR", "SELF_TO_SELF", f"{p.name}: SELF→SELF não é suportado (use loopback).", p.id)
            ok = False
        if ok:
            good.append(p)
        if p.action == "ACCEPT" and not p.src_zones and not p.dst_zones and not p.src_addrs and not p.dst_addrs and not p.services:
            r.add("WARNING", "ANY_ANY_ACCEPT", f"{p.name}: ACCEPT any→any→any.", p.id)
    for n in doc.nat:
        chk_zones(n, n.in_zones + n.out_zones + n.hairpin_zones, "zonas")
        chk_refs(n, doc.resolve_addrs, n.src_addrs + n.dst_addrs, "endereços")
        if n.service:
            chk_refs(n, doc.resolve_services, [n.service], "serviço")
        if n.hairpin_zones and not n.dst_addrs:
            r.add("ERROR", "HAIRPIN_NO_PUBLIC", f"NAT {n.name}: hairpin exige o endereço público em dst_addrs.", n.id)

    # --- IPv4/IPv6 parity (RFC 9099 operational guidance)
    for p in good:
        fam = set()
        for o in doc.resolve_addrs(p.src_addrs + p.dst_addrs):
            fam |= o.families()
        if (p.src_addrs or p.dst_addrs) and fam == {4} and p.action in ("ACCEPT", "RATE_LIMIT"):
            r.add("INFO", "IPV6_PARITY", f"{p.name}: só IPv4. Confirme se o equivalente IPv6 é intencionalmente ausente.", p.id)
    if not doc.settings.icmpv6_essentials:
        r.add("WARNING", "ICMPV6_ESSENTIALS_OFF",
              "ICMPv6 essencial desativado: viola RFC 4890 §4.3.1 (PMTUD/ND quebram).")

    # --- shadowing / duplicates / dead rules / overlaps
    spaces = [(p, space(doc, p)) for p in good if p.enabled]
    for j, (pb, sb) in enumerate(spaces):
        for i in range(j):
            pa, sa = spaces[i]
            if pa.action not in TERMINAL_ACTIONS:
                continue
            if covers(sa, sb):
                if covers(sb, sa) and pa.action == pb.action:
                    r.add("WARNING", "DUPLICATE", f"{pb.name} duplica {pa.name}.", pb.id, [pa.id])
                elif pa.action == pb.action:
                    r.add("WARNING", "REDUNDANT", f"{pb.name} é redundante: {pa.name} (antes) já cobre com a mesma ação.", pb.id, [pa.id])
                else:
                    r.add("ERROR" if pb.action != "LOG" else "WARNING", "SHADOWED",
                          f"{pb.name} ({pb.action}) nunca casa: {pa.name} ({pa.action}) acima cobre todo o tráfego.", pb.id, [pa.id])
                break
            if overlaps(sa, sb) and pa.action != pb.action and pb.action in TERMINAL_ACTIONS:
                r.add("INFO", "OVERLAP", f"{pb.name} sobrepõe parcialmente {pa.name} com ação diferente; a ordem importa.", pb.id, [pa.id])
    for p in doc.policies:
        if not p.enabled:
            r.add("INFO", "DISABLED", f"{p.name} está desabilitada.", p.id)

    # --- NAT collisions
    seen = {}
    for n in doc.nat:
        if not n.enabled or n.kind not in ("DNAT", "PORT_FORWARD", "REDIRECT"):
            continue
        try:
            svc = doc.resolve_services([n.service])[0] if n.service else None
        except KeyError:
            continue
        keys = []
        for zn in n.in_zones:
            ports = [(svc.protocol, pr.start, pr.end) for pr in svc.ports] if svc else [("ANY", 0, 65535)]
            for d in (n.dst_addrs or ["*"]):
                for pt in ports:
                    keys.append((zn, d, pt))
        for k in keys:
            for k2, other in seen.items():
                if k[0] == k2[0] and k[1] == k2[1] and (k[2][0] == k2[2][0] or "ANY" in (k[2][0], k2[2][0])) \
                        and k[2][1] <= k2[2][2] and k2[2][1] <= k[2][2] and other != n.id:
                    r.add("ERROR", "NAT_COLLISION", f"NAT {n.name} colide com outra regra de entrada na mesma zona/porta.", n.id, [other])
            seen[k] = n.id

    # --- DNAT without forward permission (simulated)
    from .simulator import Packet, simulate
    for n in doc.nat:
        if not n.enabled or n.kind not in ("DNAT", "PORT_FORWARD") or not n.dst_addrs or not n.service:
            continue
        try:
            svc = doc.resolve_services([n.service])[0]
            pub = doc.resolve_addrs(n.dst_addrs)[0]
            zone = doc.zone_by_name(n.in_zones[0])
        except (KeyError, IndexError):
            continue
        if not zone or not zone.interfaces or pub.static_networks() is None:
            continue
        port = svc.ports[0].start if svc.ports else 1
        res = simulate(doc, Packet(src="192.0.2.77" if n.family == 4 else "2001:db8:77::77",
                                   dst=str(pub.static_networks()[0].network_address), proto=svc.protocol,
                                   dport=port, in_iface=zone.interfaces[0]))
        if res.final_action not in ("ACCEPT", "RATE_LIMIT"):
            r.add("WARNING", "DNAT_NOT_PERMITTED",
                  f"NAT {n.name}: tráfego traduzido é bloqueado pela política de forward ({res.final_action}).", n.id)

    # --- management lockout
    for m in doc.settings.management:
        z = doc.zone_by_name(m.zone)
        if not z or not z.interfaces:
            r.add("ERROR", "MGMT_ZONE_INVALID", f"Acesso de gerência referencia zona inválida {m.zone}.")
            continue
        try:
            svc = doc.resolve_services([m.service])[0]
        except KeyError:
            r.add("ERROR", "MGMT_SERVICE_INVALID", "Serviço de gerência inexistente.")
            continue
        addrs = doc.settings.interface_addresses.get(z.interfaces[0], [])
        if not addrs:
            r.add("WARNING", "MGMT_NO_ADDR", f"Sem endereço conhecido para {z.interfaces[0]}; lockout não verificável.")
            continue
        fw_ip = str(ipaddress.ip_interface(addrs[0]).ip)
        net = ipaddress.ip_interface(addrs[0]).network
        src = str(next(h for h in net.hosts() if str(h) != fw_ip))
        res = simulate(doc, Packet(src=src, dst=fw_ip, proto=svc.protocol,
                                   dport=svc.ports[0].start if svc.ports else 0, in_iface=z.interfaces[0]))
        if res.final_action not in ("ACCEPT", "RATE_LIMIT"):
            r.add("ERROR", "MANAGEMENT_LOCKOUT",
                  f"Gerência {svc.name} a partir da zona {m.zone} seria bloqueada ({res.final_action}, regra {res.matched_policy_name or 'padrão'}).")
    if not doc.settings.management:
        r.add("WARNING", "MGMT_UNDEFINED", "Nenhum acesso de gerência declarado: o lockout não pode ser verificado.")

    # --- syntax
    if syntax_check:
        if rendered is None:
            from .compiler import render
            try:
                rendered = render(doc).text
            except (KeyError, ValueError) as e:
                r.syntax, r.syntax_output = "FAIL", f"render error: {e}"
                return r
        r.syntax, r.syntax_output = nft_syntax_check(rendered)
    return r


def nft_syntax_check(text: str):
    """`nft -c` inside a throwaway network namespace (unshare -n). Never touches the host netns."""
    nft, unshare = shutil.which("nft"), shutil.which("unshare")
    if not nft or not unshare:
        return "NOT_RUN", "nft/unshare unavailable"
    from .kmod_guard import check_ruleset
    ok, missing = check_ruleset(text)
    if not ok:  # INC-001: never trigger kernel module autoload on the production host
        return "NOT_RUN", f"HARD_STOP_MODULE_REQUIRED: {', '.join(missing)}"
    with tempfile.NamedTemporaryFile("w", suffix=".nft", delete=True) as f:
        f.write(text)
        f.flush()
        try:
            p = subprocess.run([unshare, "--net", "--", nft, "-c", "-f", f.name], capture_output=True, text=True, timeout=30)
        except (subprocess.TimeoutExpired, OSError) as e:
            return "NOT_RUN", str(e)
    if p.returncode == 0:
        return "PASS", ""
    if "Operation not permitted" in p.stderr and "unshare" in p.stderr:
        return "NOT_RUN", "unprivileged: syntax check delegated to broker (lab.check)"
    return "FAIL", p.stderr.replace(f.name, "candidate.nft")[-4000:]
