"""Policy simulator + packet path explainer over the canonical model. Pure function: no kernel access."""
from __future__ import annotations

import ipaddress
from dataclasses import asdict, dataclass, field
from typing import List, Optional

from pydantic import BaseModel, Field, validator

from .compiler import ICMPV4_ERRORS, ICMPV6_ERRORS, tag
from .model import SELF_ZONE, ConfigDocument, FirewallPolicy, NatRule


class Packet(BaseModel):
    src: str
    dst: str
    proto: str = Field("TCP", regex=r"^(TCP|UDP|ICMP|ICMPV6|PROTO)\Z")
    dport: int = Field(0, ge=0, le=65535)
    sport: int = Field(40000, ge=0, le=65535)
    icmp_type: Optional[str] = None
    proto_number: Optional[int] = Field(None, ge=0, le=255)
    in_iface: Optional[str] = None
    in_zone: Optional[str] = None
    ct_state: str = Field("new", regex=r"^(new|established|related|invalid)\Z")
    weekday: Optional[int] = Field(None, ge=0, le=6)
    time: Optional[str] = None  # HH:MM

    @validator("src", "dst")
    def ip(cls, v):
        ipaddress.ip_address(v)
        return v


@dataclass
class Step:
    stage: str
    result: str
    detail: str = ""


@dataclass
class SimResult:
    final_action: str = "UNKNOWN"
    reason: str = ""
    ingress_zone: Optional[str] = None
    egress_zone: Optional[str] = None
    egress_iface: Optional[str] = None
    route: Optional[str] = None
    chain: Optional[str] = None
    matched_policy_id: Optional[str] = None
    matched_policy_name: Optional[str] = None
    rule_tag: Optional[str] = None
    dnat: Optional[str] = None
    snat: Optional[str] = None
    qos_class: Optional[str] = None
    security_profile: Optional[str] = None
    logged: bool = False
    steps: List[Step] = field(default_factory=list)

    def to_dict(self):
        return asdict(self)


def _ip(s):
    return ipaddress.ip_address(s)


def _addr_match(doc, ids, ip) -> Optional[bool]:
    """True/False, or None if a dynamic object (FQDN/ASN/GEO) makes it undecidable."""
    if not ids:
        return True
    unknown = False
    for o in doc.resolve_addrs(ids):
        nets = o.static_networks()
        if nets is None:
            unknown = True
            continue
        if any(ip.version == n.version and ip in n for n in nets):
            return True
    return None if unknown else False


def _svc_match(doc, ids, pkt: Packet):
    if not ids:
        return True, None
    for s in doc.resolve_services(ids):
        if s.protocol != pkt.proto:
            continue
        if s.protocol in ("TCP", "UDP"):
            dp = not s.ports or any(r.start <= pkt.dport <= r.end for r in s.ports)
            sp = not s.src_ports or any(r.start <= pkt.sport <= r.end for r in s.src_ports)
            if dp and sp:
                return True, s
        elif s.protocol in ("ICMP", "ICMPV6"):
            if not s.icmp_types or pkt.icmp_type in s.icmp_types:
                return True, s
        elif s.proto_number == pkt.proto_number:
            return True, s
    return False, None


def _sched_match(p: FirewallPolicy, pkt: Packet):
    s = p.schedule
    if not s:
        return True
    if pkt.weekday is None or pkt.time is None:
        return None
    if s.days and pkt.weekday not in s.days:
        return False
    return s.start <= pkt.time <= s.end


def local_addresses(doc: ConfigDocument):
    out = {}
    for ifn, cidrs in doc.settings.interface_addresses.items():
        for c in cidrs:
            out[str(ipaddress.ip_interface(c).ip)] = ifn
    return out


def route_lookup(doc: ConfigDocument, dst):
    best, best_len = None, -1
    for r in doc.routes:
        if r.table != "main":
            continue
        if r.dst == "default":
            net = ipaddress.ip_network("0.0.0.0/0" if dst.version == 4 else "::/0")
            if (r.gateway and _ip(r.gateway).version != dst.version):
                continue
        else:
            net = ipaddress.ip_network(r.dst, strict=False)
        if net.version != dst.version or dst not in net:
            continue
        if net.prefixlen > best_len or (net.prefixlen == best_len and best and r.metric < best.metric):
            best, best_len = r, net.prefixlen
    return best


def simulate(doc: ConfigDocument, pkt: Packet) -> SimResult:
    R = SimResult()
    src, dst = _ip(pkt.src), _ip(pkt.dst)
    if src.version != dst.version:
        R.final_action, R.reason = "ERROR", "origem e destino de famílias diferentes"
        return R
    if pkt.proto == "ICMP" and src.version == 6 or pkt.proto == "ICMPV6" and src.version == 4:
        R.final_action, R.reason = "ERROR", "protocolo ICMP incompatível com a família"
        return R

    # 1. ingress
    zone = pkt.in_zone or (doc.zone_of_iface(pkt.in_iface) if pkt.in_iface else None)
    R.ingress_zone = zone
    R.steps.append(Step("ingress", zone or "SEM ZONA",
                        f"interface {pkt.in_iface or '?'} → zona {zone or '(nenhuma: só políticas com origem any casam)'}"))

    # 2. conntrack
    if pkt.ct_state in ("established", "related"):
        R.steps.append(Step("conntrack", "ACCEPT", f"estado {pkt.ct_state}: aceito pelo prelúdio stateful"))
        R.final_action, R.reason = "ACCEPT", f"conntrack {pkt.ct_state}"
        return R
    if pkt.ct_state == "invalid" and doc.settings.drop_invalid:
        R.steps.append(Step("conntrack", "DROP", "estado INVALID descartado (drop_invalid)"))
        R.final_action, R.reason = "DROP", "conntrack invalid"
        return R
    R.steps.append(Step("conntrack", "NEW", "conexão nova: avaliar NAT e políticas"))

    # 3. DNAT (prerouting)
    for n in doc.nat:
        if not n.enabled or n.kind not in ("DNAT", "PORT_FORWARD", "REDIRECT", "ONE_TO_ONE") or n.family != src.version:
            continue
        zones_ok = zone in n.in_zones or zone in n.hairpin_zones
        if not zones_ok:
            continue
        if zone in n.hairpin_zones and zone not in n.in_zones and not n.dst_addrs:
            continue
        if n.kind == "ONE_TO_ONE":
            pub = doc.resolve_addrs(n.dst_addrs)[0]
            if str(dst) != pub.value:
                continue
            R.dnat = n.translate_addr
        else:
            if _addr_match(doc, n.src_addrs, src) is False or _addr_match(doc, n.dst_addrs, dst) is not True:
                continue
            if n.service:
                ok, _ = _svc_match(doc, [n.service], pkt)
                if not ok:
                    continue
            if n.kind == "REDIRECT":
                R.dnat = f"(firewall):{n.translate_port}"
                R.steps.append(Step("dnat", "REDIRECT", f"{n.name}: redirect para porta local {n.translate_port}"))
                dst_new, pkt = None, pkt.copy(update={"dport": n.translate_port})
                break
            R.dnat = n.translate_addr + (f":{n.translate_port}" if n.translate_port else "")
        R.steps.append(Step("dnat", "DNAT", f"{n.name} [{tag(n.id)}]: {dst} → {R.dnat}"))
        dst = _ip(n.translate_addr)
        if n.translate_port:
            pkt = pkt.copy(update={"dport": n.translate_port})
        if zone in n.hairpin_zones and zone not in n.in_zones:
            R.steps.append(Step("dnat", "HAIRPIN", "acesso interno ao endereço público (hairpin NAT)"))
        break
    else:
        R.steps.append(Step("dnat", "-", "nenhuma regra de DNAT casou"))

    # 4. routing
    locals_ = local_addresses(doc)
    redirected = R.dnat is not None and R.dnat.startswith("(firewall)")
    if redirected or str(dst) in locals_:
        chain, egress_zone = "input", SELF_ZONE
        R.steps.append(Step("routing", "LOCAL", f"destino {dst} é o próprio firewall → cadeia input"))
    else:
        rt = route_lookup(doc, dst)
        if rt is None:
            R.steps.append(Step("routing", "NO_ROUTE", f"sem rota para {dst}"))
            R.final_action, R.reason = "NO_ROUTE", "sem rota (ICMP unreachable)"
            return R
        R.route = f"{rt.dst} via {rt.gateway or 'link'} dev {rt.dev} table {rt.table}"
        R.egress_iface = rt.dev
        egress_zone = doc.zone_of_iface(rt.dev) if rt.dev else None
        chain = "forward"
        R.steps.append(Step("routing", "FORWARD", f"rota {R.route} → zona {egress_zone or '(nenhuma)'}"))
        if any(r.table != "main" for r in doc.routes):
            R.steps.append(Step("routing", "NOTE", "tabelas de policy routing não são avaliadas pelo simulador"))
    R.egress_zone, R.chain = egress_zone, chain

    # 5. filter: essentials prelude
    if pkt.proto == "ICMPV6" and doc.settings.icmpv6_essentials and pkt.icmp_type in ICMPV6_ERRORS:
        R.steps.append(Step("filter", "ACCEPT", f"ICMPv6 {pkt.icmp_type} essencial (RFC 4890)"))
        R.final_action, R.reason = "ACCEPT", "ICMPv6 essencial"
        return R
    if pkt.proto == "ICMP" and doc.settings.icmpv4_essentials and pkt.icmp_type in ICMPV4_ERRORS:
        R.steps.append(Step("filter", "ACCEPT", f"ICMP {pkt.icmp_type} essencial"))
        R.final_action, R.reason = "ACCEPT", "ICMP essencial"
        return R

    uncertain = []
    for p in doc.policies:
        if not p.enabled:
            continue
        if chain == "input":
            if SELF_ZONE not in p.dst_zones or SELF_ZONE in p.src_zones:
                continue
        else:
            if SELF_ZONE in p.src_zones or (p.dst_zones and SELF_ZONE in p.dst_zones and len(p.dst_zones) == 1):
                continue
            if p.dst_zones and egress_zone not in p.dst_zones:
                continue
        if p.src_zones and zone not in p.src_zones:
            continue
        sm, dm = _addr_match(doc, p.src_addrs, src), _addr_match(doc, p.dst_addrs, dst)
        svc_ok, svc = _svc_match(doc, p.services, pkt)
        sch = _sched_match(p, pkt)
        if sm is False or dm is False or not svc_ok or sch is False:
            continue
        if sm is None or dm is None or sch is None:
            uncertain.append(p.name)
            R.steps.append(Step("filter", "UNCERTAIN", f"{p.name}: depende de objeto dinâmico/horário não informado"))
            continue
        if p.action == "LOG":
            R.logged = True
            R.steps.append(Step("filter", "LOG", f"{p.name} [{tag(p.id)}]: registra e continua"))
            continue
        R.matched_policy_id, R.matched_policy_name, R.rule_tag = p.id, p.name, tag(p.id)
        R.qos_class, R.security_profile = p.qos_class, p.security_profile
        R.logged = R.logged or p.log
        R.final_action = p.action
        extra = f" (até {p.rate_limit.rate}/{p.rate_limit.per}, excedente descartado)" if p.action == "RATE_LIMIT" else ""
        R.steps.append(Step("filter", p.action, f"política #{doc.policies.index(p) + 1} {p.name} [{tag(p.id)}]{extra}"))
        R.reason = f"política {p.name}"
        break
    else:
        default = doc.settings.input_default if chain == "input" else doc.settings.forward_default
        R.final_action = default
        R.reason = f"política padrão da cadeia {chain}" + (f"; incerto por {uncertain}" if uncertain else "")
        R.steps.append(Step("filter", default, f"nenhuma política casou → padrão {default}"))
    if uncertain and R.final_action:
        R.reason += f" (atenção: {', '.join(uncertain)} pode casar antes)"

    # 6. SNAT (postrouting)
    if R.final_action in ("ACCEPT", "RATE_LIMIT") and chain == "forward":
        for n in doc.nat:
            if not n.enabled or n.family != src.version or n.kind not in ("SNAT", "MASQUERADE", "ONE_TO_ONE"):
                continue
            if n.kind == "ONE_TO_ONE":
                if str(src) == n.translate_addr and egress_zone in (n.out_zones or n.in_zones):
                    R.snat = doc.resolve_addrs(n.dst_addrs)[0].value
                else:
                    continue
            else:
                if egress_zone not in n.out_zones:
                    continue
                if _addr_match(doc, n.src_addrs, src) is not True or _addr_match(doc, n.dst_addrs, dst) is False:
                    continue
                if n.kind == "MASQUERADE":
                    eg = [c for c in doc.settings.interface_addresses.get(R.egress_iface or "", [])
                          if ipaddress.ip_interface(c).version == src.version]
                    R.snat = f"masquerade ({ipaddress.ip_interface(eg[0]).ip if eg else 'IP da interface'})"
                else:
                    R.snat = n.translate_addr
            R.steps.append(Step("snat", "SNAT", f"{n.name} [{tag(n.id)}]: origem {src} → {R.snat}"))
            break
        for n in doc.nat:  # hairpin masquerade
            if n.enabled and zone in n.hairpin_zones and R.dnat and str(dst) == n.translate_addr:
                R.snat = R.snat or "masquerade (hairpin)"
                R.steps.append(Step("snat", "HAIRPIN", "masquerade de retorno para hairpin"))
                break
    if R.qos_class:
        R.steps.append(Step("qos", R.qos_class, "classe herdada da política"))
    R.steps.append(Step("final", R.final_action, R.reason))
    return R
