"""SD-WAN engine: metrics, quorum, hysteresis state machine, quality score, ranking, steering explainer,
network validation and candidate plan generation. PURE: no sockets, no kernel. Probing lives in probes.py.

Metric definitions (no undefined "jitter"):
  latency_ms   = median of RTT samples in the window (robust to outliers)
  jitter_ms    = mean |RTT_i - RTT_(i-1)| over consecutive successful samples — round-trip IPDV,
                 i.e. the RFC 3393 IPDV metric applied to RTT (RFC 5481 discusses PDV vs IPDV; we report IPDV)
  loss_pct     = 100 * lost / sent  (cf. RFC 7680 one-way loss; here round-trip, documented as such)
  availability = 100 * rounds_with_quorum / rounds
Windows: short (last 6 rounds), medium (60), long (360); EWMA(alpha=0.2) on latency for display."""
from __future__ import annotations

import ipaddress
import statistics
import time
from collections import deque
from dataclasses import asdict, dataclass, field
from typing import Deque, Dict, List, Optional

from .analyzer import ValidationReport
from .model import ConfigDocument
from .network import DEFAULT_PROFILES, QualityProfile, WanLink

TABLE_BASE, MARK_MASK, RULE_PRIO_BASE = 1001, 0x000000FF, 10000
TAILSCALE_RESERVED = {"tables": {52}, "mark_mask": 0x00FF0000, "rule_prios": range(5200, 5300)}


# ------------------------------------------------------------------ metrics
@dataclass
class ProbeResult:
    ts: float
    probe: str
    role: str
    ok: bool
    rtt_ms: Optional[float] = None
    source_ip: Optional[str] = None
    interface: Optional[str] = None
    table: Optional[str] = None


@dataclass
class Round:
    ts: float
    results: List[ProbeResult]
    verdict: str          # UP / DEGRADED / DOWN / DNS_DEGRADED / BLACKHOLE
    detail: str = ""


def evaluate_round(results: List[ProbeResult], quorum_up: int, quorum_degraded: int) -> Round:
    """Quorum over INTERNET+DNS probes; gateway probes alone never prove Internet reachability (§289)."""
    ext = [r for r in results if r.role in ("INTERNET", "SERVICE")]
    dns = [r for r in results if r.role == "DNS"]
    gw = [r for r in results if r.role == "GATEWAY"]
    counted = ext + dns
    ok = sum(1 for r in counted if r.ok)
    ext_ok = sum(1 for r in ext if r.ok)
    ts = max((r.ts for r in results), default=time.time())
    if gw and all(r.ok for r in gw) and counted and ok == 0:
        return Round(ts, results, "BLACKHOLE", "gateway responde, mas nenhum alvo externo responde")
    if ext and ext_ok >= max(1, min(len(ext), quorum_degraded)) and dns and not any(r.ok for r in dns):
        return Round(ts, results, "DNS_DEGRADED", "conectividade IP ok, resolução DNS falhando")
    if ok >= quorum_up:
        return Round(ts, results, "UP", f"{ok}/{len(counted)} probes ok")
    if ok >= quorum_degraded:
        return Round(ts, results, "DEGRADED", f"{ok}/{len(counted)} probes ok")
    return Round(ts, results, "DOWN", f"{ok}/{len(counted)} probes ok (quorum {quorum_up})")


@dataclass
class Window:
    rtts: Deque[float]
    sent: int = 0
    lost: int = 0
    rounds: int = 0
    rounds_ok: int = 0


class LinkMetrics:
    SIZES = {"short": 6, "medium": 60, "long": 360}

    def __init__(self):
        self.w = {k: deque(maxlen=n) for k, n in self.SIZES.items()}   # deque of Round
        self.ewma: Optional[float] = None

    def add(self, rnd: Round, alpha: float = 0.2):
        for d in self.w.values():
            d.append(rnd)
        rtts = [r.rtt_ms for r in rnd.results if r.ok and r.rtt_ms is not None and r.role != "GATEWAY"]
        if rtts:
            m = statistics.median(rtts)
            self.ewma = m if self.ewma is None else alpha * m + (1 - alpha) * self.ewma

    def summary(self, window: str = "medium") -> Optional[dict]:
        rounds = list(self.w[window])
        if not rounds:
            return None
        res = [r for rd in rounds for r in rd.results if r.role != "GATEWAY"]
        sent, lost = len(res), sum(1 for r in res if not r.ok)
        seq = [r.rtt_ms for r in sorted(res, key=lambda r: r.ts) if r.ok and r.rtt_ms is not None]
        jitter = statistics.mean(abs(b - a) for a, b in zip(seq, seq[1:])) if len(seq) > 1 else 0.0
        return {"latency_ms": round(statistics.median(seq), 2) if seq else None,
                "jitter_ms": round(jitter, 2), "loss_pct": round(100 * lost / sent, 3) if sent else None,
                "availability_pct": round(100 * sum(1 for rd in rounds if rd.verdict in ("UP", "DEGRADED", "DNS_DEGRADED")) / len(rounds), 3),
                "samples": sent, "rounds": len(rounds), "ewma_latency_ms": round(self.ewma, 2) if self.ewma else None}


# ------------------------------------------------------------------ state machine with hysteresis
@dataclass
class LinkState:
    state: str = "RECOVERING"     # UP DEGRADED DOWN RECOVERING QUARANTINED (+ MAINTENANCE/DRAIN flags on link)
    since: float = field(default_factory=time.time)
    fail_streak: int = 0
    ok_streak: int = 0
    transitions: List[float] = field(default_factory=list)
    events: List[dict] = field(default_factory=list)

    def _go(self, new, now, reason):
        if new != self.state:
            self.events.append({"ts": now, "from": self.state, "to": new, "reason": reason})
            self.transitions.append(now)
            self.state, self.since = new, now

    def feed(self, rnd: Round, h, now: Optional[float] = None) -> str:
        now = now or rnd.ts
        self.transitions = [t for t in self.transitions if now - t <= h.flap_window_s]
        if self.state == "QUARANTINED":
            if now - self.since >= h.hold_down_s:
                self._go("RECOVERING", now, "fim do hold-down de quarentena")
            else:
                return self.state
        bad = rnd.verdict in ("DOWN", "BLACKHOLE")
        if bad:
            self.fail_streak += 1
            self.ok_streak = 0
        else:
            self.ok_streak += 1
            self.fail_streak = 0
        if self.state in ("UP", "DEGRADED"):
            if bad and self.fail_streak >= h.fail_threshold:
                self._go("DOWN", now, f"{self.fail_streak} rodadas sem quorum ({rnd.detail})")
            elif not bad:
                self._go("DEGRADED" if rnd.verdict in ("DEGRADED", "DNS_DEGRADED") else "UP", now, rnd.detail)
        elif self.state == "DOWN":
            if self.ok_streak >= h.success_threshold and now - self.since >= h.recovery_delay_s:
                self._go("RECOVERING", now, f"{self.ok_streak} rodadas boas consecutivas")
        elif self.state == "RECOVERING":
            if bad:
                self._go("DOWN", now, "falhou durante recuperação")
            elif now - self.since >= h.min_stable_s and self.ok_streak >= h.success_threshold:
                self._go("UP", now, "estável pelo período mínimo")
        if len(self.transitions) > h.flap_limit and self.state != "QUARANTINED":
            self._go("QUARANTINED", now, f"flapping: {len(self.transitions)} transições em {h.flap_window_s}s")
        return self.state


# ------------------------------------------------------------------ score / ranking / weights
def _clamp(x):
    return max(0.0, min(1.0, x))


def quality_score(m: Optional[dict], p: QualityProfile, app_score: Optional[float] = None) -> Optional[dict]:
    """0-100. Each component in [0,1]; weights from the profile (not universal)."""
    if not m or m.get("latency_ms") is None:
        return None
    comp = {
        "availability": _clamp((m["availability_pct"] - (p.min_availability_pct - 10)) / 10),
        "latency": _clamp(1 - m["latency_ms"] / (2 * p.max_latency_ms)),
        "loss": _clamp(1 - (m["loss_pct"] or 0) / (2 * p.max_loss_pct or 1)),
        "jitter": _clamp(1 - m["jitter_ms"] / (2 * p.max_jitter_ms)),
        "application": _clamp(app_score) if app_score is not None else None,
    }
    w = {k: v for k, v in p.weights.items() if comp.get(k) is not None}
    tot = sum(w.values())
    score = 100 * sum(comp[k] * w[k] for k in w) / tot if tot else 0
    within = (m["latency_ms"] <= p.max_latency_ms and (m["loss_pct"] or 0) <= p.max_loss_pct
              and m["jitter_ms"] <= p.max_jitter_ms and m["availability_pct"] >= p.min_availability_pct)
    return {"score": round(score, 1), "components": {k: (round(v, 3) if v is not None else None) for k, v in comp.items()},
            "weights": w, "within_thresholds": within}


def effective_weights(links: List[WanLink], scores: Dict[str, Optional[float]]) -> Dict[str, float]:
    """effective = capacity_weight x quality_factor x policy_factor, normalized, never negative."""
    raw = {}
    for l in links:
        cap = l.weight or max(1, round(l.down_mbps / 100))
        q = scores.get(l.id)
        qf = 1.0 if q is None else max(0.0, q / 100)
        pf = 0.0 if (l.maintenance or l.drain or not l.enabled) else 1.0
        raw[l.id] = max(0.0, cap * qf * pf)
    tot = sum(raw.values())
    return {k: (round(v / tot, 4) if tot else 0.0) for k, v in raw.items()}


ELIGIBLE = {"UP": 0, "DEGRADED": 1, "RECOVERING": 9, "DOWN": 9, "QUARANTINED": 9}


def rank(doc: ConfigDocument, profile_name: str, metrics: Dict[str, Optional[dict]], states: Dict[str, str]) -> dict:
    prof = profile(doc, profile_name)
    items = []
    for l in doc.wan_links:
        m = metrics.get(l.id)
        q = quality_score(m, prof)
        st = "MAINTENANCE" if l.maintenance else "DRAIN" if l.drain else ("DISABLED" if not l.enabled else states.get(l.id, "UNKNOWN"))
        items.append({"link_id": l.id, "name": l.name, "provider": l.provider, "state": st,
                      "score": q["score"] if q else None, "components": q["components"] if q else None,
                      "within_thresholds": q["within_thresholds"] if q else None,
                      "latency_ms": m and m.get("latency_ms"), "jitter_ms": m and m.get("jitter_ms"),
                      "loss_pct": m and m.get("loss_pct"), "availability_pct": m and m.get("availability_pct"),
                      "capacity_down_mbps": l.down_mbps, "capacity_up_mbps": l.up_mbps, "cost": l.cost, "metered": l.metered})
    items.sort(key=lambda x: (ELIGIBLE.get(x["state"], 9), -(x["score"] if x["score"] is not None else -1), x["cost"]))
    for i, it in enumerate(items, 1):
        it["rank"] = i
    return {"profile": prof.name, "measured": any(i["score"] is not None for i in items), "items": items}


def profile(doc: ConfigDocument, name: Optional[str]) -> QualityProfile:
    for p in doc.quality_profiles:
        if p.name == name:
            return p
    for p in DEFAULT_PROFILES:
        if p["name"] == (name or "WEB"):
            return QualityProfile(**p)
    return QualityProfile(name="WEB")


# ------------------------------------------------------------------ steering explainer
def explain_steering(doc: ConfigDocument, src: str, dst: str, proto: str, dport: int,
                     metrics: Dict[str, Optional[dict]], states: Dict[str, str], profile_name: Optional[str] = None,
                     in_zone: Optional[str] = None) -> dict:
    from .simulator import _addr_match, _svc_match, Packet
    s_ip, d_ip = ipaddress.ip_address(src), ipaddress.ip_address(dst)
    pkt = Packet(src=src, dst=dst, proto=proto, dport=dport)
    pol = None
    for p in doc.sdwan_policies:
        if not p.enabled or (p.src_zones and in_zone not in p.src_zones):
            continue
        if _addr_match(doc, p.src_addrs, s_ip) is not True or _addr_match(doc, p.dst_addrs, d_ip) is False:
            continue
        if not _svc_match(doc, p.services, pkt)[0]:
            continue
        pol = p
        break
    prof = profile(doc, profile_name or (pol.profile if pol else None))
    pref = pol.preference if pol else prof.steering
    ranking = rank(doc, prof.name, metrics, states)["items"]
    by_id = {l.id: l for l in doc.wan_links}
    cands, why_not = [], {}
    for it in ranking:
        l = by_id[it["link_id"]]
        if it["state"] not in ("UP", "DEGRADED"):
            why_not[l.id] = f"inelegível: {it['state']}"
            continue
        if pol and pref == "SPECIFIC_WAN" and l.id != pol.specific_link and l.id not in pol.fallback:
            why_not[l.id] = "fora da política (link específico)"
            continue
        if pol and pref == "WAN_GROUP" and pol.group:
            grp = next((g for g in doc.link_groups if g.id == pol.group), None)
            if grp and l.id not in grp.members:
                why_not[l.id] = "fora do grupo da política"
                continue
        cands.append(it)
    keyf = {
        "BEST_QUALITY": lambda x: (-(x["score"] or 0),),
        "LOW_LATENCY": lambda x: (x["latency_ms"] if x["latency_ms"] is not None else 1e9,),
        "LOW_LOSS": lambda x: (x["loss_pct"] if x["loss_pct"] is not None else 1e9, -(x["score"] or 0)),
        "LOW_JITTER": lambda x: (x["jitter_ms"] if x["jitter_ms"] is not None else 1e9, x["loss_pct"] or 0),
        "CHEAPEST": lambda x: (x["cost"], -(x["score"] or 0)),
        "HIGH_BANDWIDTH": lambda x: (-x["capacity_down_mbps"], -(x["score"] or 0)),
        "MOST_STABLE": lambda x: (-(x["availability_pct"] or 0), x["jitter_ms"] or 0),
    }.get(pref, lambda x: (-(x["score"] or 0),))
    if pol and pref == "SPECIFIC_WAN":
        order = [pol.specific_link] + pol.fallback
        cands.sort(key=lambda x: order.index(x["link_id"]) if x["link_id"] in order else 99)
    elif pol and pol.fallback and not any(c["score"] is not None for c in cands):
        order = pol.fallback
        cands.sort(key=lambda x: order.index(x["link_id"]) if x["link_id"] in order else 99)
    else:
        within = [c for c in cands if c["within_thresholds"]]
        rest = [c for c in cands if not c["within_thresholds"]]
        cands = sorted(within, key=keyf) + sorted(rest, key=keyf)
    reasons = []
    if not cands:
        return {"selected_link": None, "policy": pol.name if pol else None, "profile": prof.name, "preference": pref,
                "reason": "nenhum link elegível", "candidates": _cand_view(ranking, why_not), "measured": False}
    win = cands[0]
    l = by_id[win["link_id"]]
    if win["score"] is None:
        reasons.append("sem medição de qualidade (probes desligados): ordem estática/prioridade")
    else:
        reasons.append(f"preferência {pref} do perfil {prof.name}")
        if win["within_thresholds"]:
            reasons.append("dentro dos limites do perfil")
        for other in cands[1:3]:
            diffs = []
            for k, lab in (("jitter_ms", "jitter"), ("loss_pct", "perda"), ("latency_ms", "latência")):
                if win[k] is not None and other[k] is not None and win[k] < other[k]:
                    diffs.append(f"{lab} menor ({win[k]} vs {other[k]})")
            if diffs:
                reasons.append(f"vs {other['name']}: " + ", ".join(diffs))
    idx = doc.wan_links.index(l)
    return {"selected_link": l.name, "selected_link_id": l.id, "policy": pol.name if pol else None, "profile": prof.name,
            "preference": pref, "routing_table": f"wan_{_slug(l.name)} ({TABLE_BASE + idx})",
            "nexthop": l.ipv4_gateway or f"DHCP gateway em {l.interface}", "egress_interface": l.interface,
            "nat": {"MASQUERADE": f"masquerade em {l.interface}", "SNAT_POOL": "SNAT para bloco adicional",
                    "NONE": "sem NAT"}[l.nat_policy],
            "flow_stickiness": "conntrack mark: a sessão permanece neste link enquanto ele estiver funcional",
            "reason": "; ".join(reasons), "candidates": _cand_view(ranking, why_not), "measured": win["score"] is not None}


def _cand_view(ranking, why_not):
    return [{"name": r["name"], "score": r["score"], "latency_ms": r["latency_ms"], "jitter_ms": r["jitter_ms"],
             "loss_pct": r["loss_pct"], "state": r["state"], "eligible": r["link_id"] not in why_not,
             "why": why_not.get(r["link_id"], "elegível")} for r in ranking]


def _slug(s):
    return "".join(c.lower() if c.isalnum() else "_" for c in s)[:24]


# ------------------------------------------------------------------ validation (§315)
def validate_network(doc: ConfigDocument, observed: Optional[dict] = None) -> ValidationReport:
    r = ValidationReport()
    observed = observed or {}
    links = {l.id: l for l in doc.wan_links}
    addrs = []   # (iface, interface-address, owner)
    for l in doc.wan_links:
        if l.ipv4_address:
            addrs.append((l.interface, ipaddress.ip_interface(l.ipv4_address), f"WAN {l.name}"))
            gw = ipaddress.ip_address(l.ipv4_gateway) if l.ipv4_gateway else None
            net = ipaddress.ip_interface(l.ipv4_address).network
            if gw and gw not in net:
                r.add("ERROR", "GATEWAY_UNREACHABLE", f"{l.name}: gateway {gw} fora da rede de trânsito {net}.", l.id)
            if gw and gw == ipaddress.ip_interface(l.ipv4_address).ip:
                r.add("ERROR", "DUPLICATE_IP", f"{l.name}: gateway igual ao próprio endereço.", l.id)
        if l.ipv4_mode == "PPPOE" and l.mtu > 1492:
            r.add("WARNING", "POTENTIAL_MTU_BLACKHOLE", f"{l.name}: PPPoE com MTU {l.mtu} (> 1492; overhead de 8 bytes). "
                                                       "PMTUD (RFC 1191/8201) pode falhar.", l.id)
        if l.ipv4_mode == "PPPOE" and l.mss_policy == "DISABLED":
            r.add("WARNING", "MSS_DISABLED_PPPOE", f"{l.name}: PPPoE sem MSS clamping; risco de blackhole com PMTUD filtrado.", l.id)
        if l.mss_policy == "CUSTOM" and l.mss_value and l.mss_value > l.mtu - 40:
            r.add("ERROR", "MSS_ABOVE_MTU", f"{l.name}: MSS {l.mss_value} > MTU-40.", l.id)
        if l.health_profile and not any(p.id == l.health_profile for p in doc.probe_sets):
            r.add("ERROR", "DANGLING_REF", f"{l.name}: probe set inexistente.", l.id)
        if not l.health_profile:
            r.add("WARNING", "NO_HEALTH_PROFILE", f"{l.name}: sem health check; failover dependeria só de carrier (não permitido).", l.id)
        if l.ipv6_mode != "NONE" and len([x for x in doc.wan_links if x.ipv6_mode != "NONE"]) > 1:
            r.add("INFO", "IPV6_MULTIHOMING", "Vários uplinks IPv6: a escolha de saída deve respeitar o prefixo de origem (RFC 8028).", l.id)
    for v in doc.vlans:
        if v.ipv4:
            addrs.append((f"{v.parent}.{v.vlan_id}", ipaddress.ip_interface(v.ipv4), f"VLAN {v.name}"))
    for n in doc.lan_networks:
        if n.ipv4_cidr:
            addrs.append((n.interface + (f".{n.vlan_id}" if n.vlan_id else ""), ipaddress.ip_interface(n.ipv4_cidr), f"LAN {n.name}"))
    seen_ip = {}
    for i, (ifn, ia, own) in enumerate(addrs):
        if str(ia.ip) in seen_ip:
            r.add("ERROR", "DUPLICATE_IP", f"{own}: IP {ia.ip} já usado por {seen_ip[str(ia.ip)]}.")
        seen_ip[str(ia.ip)] = own
        for jfn, ja, jown in addrs[i + 1:]:
            if ifn != jfn and ia.network.overlaps(ja.network):
                r.add("ERROR", "SUBNET_OVERLAP", f"{own} ({ia.network}) sobrepõe {jown} ({ja.network}).")
    for l in doc.wan_links:
        for b in l.additional_blocks:
            bn = ipaddress.ip_network(b, strict=False)
            for ifn, ia, own in addrs:
                if own != f"WAN {l.name}" and ia.network.overlaps(bn) and not own.startswith(("LAN", "VLAN", "DMZ")):
                    r.add("WARNING", "BLOCK_OVERLAP", f"{l.name}: bloco {bn} sobrepõe {own}.", l.id)
    seen_v = {}
    parents_mtu = {l.interface: l.mtu for l in doc.wan_links}
    for b in doc.bonds:
        parents_mtu[b.name] = b.mtu
    for v in doc.vlans:
        k = (v.parent, v.vlan_id)
        if k in seen_v:
            r.add("ERROR", "DUPLICATE_VLAN", f"VLAN {v.vlan_id} duplicada em {v.parent} ({seen_v[k]} e {v.name}).", v.id)
        seen_v[k] = v.name
        pm = parents_mtu.get(v.parent)
        if pm and v.mtu > pm:
            r.add("ERROR", "MTU_MISMATCH", f"VLAN {v.name}: MTU {v.mtu} > MTU da interface pai {pm}.", v.id)
        if observed.get("interfaces") is not None and v.parent not in observed["interfaces"]:
            r.add("WARNING", "PARENT_NOT_FOUND", f"VLAN {v.name}: interface pai {v.parent} não existe no host observado.", v.id)
    for g in doc.link_groups:
        for m in g.members:
            if m not in links:
                r.add("ERROR", "DANGLING_REF", f"Grupo {g.name}: link inexistente {m}.", g.id)
        if g.kind == "LOAD_BALANCE" and len(g.members) < 2:
            r.add("WARNING", "LB_SINGLE_MEMBER", f"Grupo {g.name}: balanceamento com menos de 2 links.", g.id)
    for p in doc.sdwan_policies:
        for m in ([p.specific_link] if p.specific_link else []) + p.fallback:
            if m not in links:
                r.add("ERROR", "DANGLING_REF", f"Política {p.name}: link inexistente.", p.id)
    for n in doc.lan_networks:
        if n.dhcp_mode == "SERVER" and observed.get("dhcp_server_running"):
            r.add("ERROR", "DHCP_CONFLICT", f"{n.name}: já existe servidor DHCP ativo no host (dhcpd). APPLY bloqueado até confirmação explícita.", n.id)
    if len([l for l in doc.wan_links if l.enabled]) > 1 and observed.get("rp_filter") == "1":
        r.add("WARNING", "RPF_STRICT_MULTIWAN", "rp_filter STRICT com múltiplos WAN pode descartar retorno assimétrico; não alterado automaticamente.")
    # conflicts with existing policy routing (Tailscale)
    for i, l in enumerate(doc.wan_links):
        if TABLE_BASE + i in TAILSCALE_RESERVED["tables"]:
            r.add("ERROR", "TABLE_CONFLICT", "tabela colide com Tailscale.")
    mgmt_ifs = set(observed.get("management_interfaces", []))
    for l in doc.wan_links:
        if l.interface in mgmt_ifs:
            r.add("WARNING", "MANAGEMENT_PATH_AFFECTED", f"{l.name}: {l.interface} carrega caminho de gerência; exige commit-confirmed e verificação de lockout.", l.id)
    return r


# ------------------------------------------------------------------ candidate plan (plug-and-play, NOT applied)
def generate_plan(doc: ConfigDocument) -> dict:
    """Intent -> technical details (iproute2/nft). Text only; nothing executed. Avoids Tailscale's tables/marks/prios."""
    cmds, nft = [], []
    for i, l in enumerate(doc.wan_links):
        t, mark, prio = TABLE_BASE + i, i + 1, RULE_PRIO_BASE + 10 * i
        dev = l.interface
        gw = l.ipv4_gateway
        cmds.append(f"# {l.name} ({l.provider or 'sem provedor'}) — tabela wan_{_slug(l.name)}={t}, mark 0x{mark:x}/0x{MARK_MASK:x}")
        if gw:
            cmds.append(f"ip route replace default via {gw} dev {dev} table {t}")
        else:
            cmds.append(f"# default da tabela {t} via gateway DHCP de {dev} (hook do networkd/adapter)")
        if l.ipv4_address:
            net = ipaddress.ip_interface(l.ipv4_address).network
            cmds.append(f"ip route replace {net} dev {dev} table {t}")
            cmds.append(f"ip rule add from {net} lookup {t} priority {prio}")
        for b in l.additional_blocks:
            cmds.append(f"ip rule add from {ipaddress.ip_network(b, strict=False)} lookup {t} priority {prio + 1}")
        cmds.append(f"ip rule add fwmark 0x{mark:x}/0x{MARK_MASK:x} lookup {t} priority {prio + 2}")
        nft.append(f'meta mark & 0x{MARK_MASK:08x} == 0x{mark:08x} oifname "{dev}" masquerade comment "fwc:wan {l.name}"'
                   if l.nat_policy == "MASQUERADE" else f'# {l.name}: NAT {l.nat_policy}')
    lb = [g for g in doc.link_groups if g.kind in ("LOAD_BALANCE", "SDWAN") and g.lb_method in ("ECMP", "WEIGHTED_PER_FLOW")]
    for g in lb:
        hops = []
        for lid in g.members:
            l = next((x for x in doc.wan_links if x.id == lid), None)
            if l and l.ipv4_gateway:
                hops.append(f"nexthop via {l.ipv4_gateway} dev {l.interface} weight {l.weight or max(1, round(l.down_mbps / 100))}")
        if hops:
            cmds.append(f"# grupo {g.name}: multipath do kernel por FLUXO (hash L3/L4), não agrega banda de um único fluxo")
            cmds.append("ip route replace default table main " + " ".join(hops))
    return {"applied": False, "gate": "WAN_LINK_MANAGEMENT/POLICY_ROUTING/SDWAN_* = NOT_AUTHORIZED",
            "iproute2": cmds,
            "nft": ["# prerouting: restaura mark da conexão (stickiness por sessão)",
                    f"ct mark & 0x{MARK_MASK:08x} != 0 meta mark set ct mark & 0x{MARK_MASK:08x}",
                    "# decisão para fluxos novos é escrita pelo engine via set/map; depois:",
                    f"ct state new meta mark & 0x{MARK_MASK:08x} != 0 ct mark set meta mark & 0x{MARK_MASK:08x}"] + nft,
            "notes": ["tabelas 1001+, marks no byte baixo e prioridades 10000+ evitam colisão com Tailscale (tabela 52, mark 0xff0000, prio 52xx)",
                      "rp_filter não é alterado (multi-WAN pode exigir LOOSE; apenas detectar/alertar)",
                      "aplicação futura: adapter do gerenciador dono (Netplan/networkd) + commit-confirmed + LKG_NETWORK"]}
