"""NETWORK ORCHESTRATION & SD-WAN PLANE — canonical model (candidate only; production stays read-only)."""
from __future__ import annotations

import ipaddress
from enum import Enum
from typing import List, Optional

from pydantic import Field, root_validator, validator

from .model import IFNAME_RE, Strict, _name, new_id


def _cidr(v):
    if v:
        ipaddress.ip_interface(v)
    return v


class IfRole(str, Enum):
    PHYSICAL = "PHYSICAL"; VLAN = "VLAN"; BOND = "BOND"; BRIDGE = "BRIDGE"; LOOPBACK = "LOOPBACK"; VPN = "VPN"
    TUNNEL = "TUNNEL"; VRF = "VRF"; PPPOE = "PPPoE"; DHCP_WAN = "DHCP_WAN"; STATIC_WAN = "STATIC_WAN"; LAN = "LAN"
    DMZ = "DMZ"; MGMT = "MGMT"; TRANSIT = "TRANSIT"; CUSTOM = "CUSTOM"


class LinkType(str, Enum):
    FIBER = "FIBER"; ETHERNET_TRANSIT = "ETHERNET_TRANSIT"; PPPOE = "PPPoE"; CABLE = "CABLE"; DSL = "DSL"
    STARLINK = "STARLINK"; LTE = "LTE"; G5 = "5G"; RADIO = "RADIO"; SATELLITE = "SATELLITE"; OTHER = "OTHER"


class WanLink(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    interface: str
    provider: str = ""
    description: str = ""
    link_type: LinkType = LinkType.OTHER
    ipv4_mode: str = Field("DHCP", regex=r"^(DHCP|STATIC|PPPOE|NONE)\Z")
    ipv4_address: Optional[str] = None          # transit, e.g. 200.10.10.2/30
    ipv4_gateway: Optional[str] = None
    additional_blocks: List[str] = []           # routed public blocks; gateway need NOT be inside them (§208)
    ipv6_mode: str = Field("NONE", regex=r"^(NONE|SLAAC|DHCPV6|DHCPV6_PD|STATIC)\Z")
    ipv6_addresses: List[str] = []
    ipv6_gateway: Optional[str] = None
    delegated_prefix: Optional[str] = None
    mtu: int = Field(1500, ge=576, le=9216)
    mss_policy: str = Field("AUTO", regex=r"^(AUTO|DISABLED|CUSTOM)\Z")
    mss_value: Optional[int] = Field(None, ge=536, le=9176)
    link_speed_mbps: Optional[int] = Field(None, ge=1)
    down_mbps: int = Field(..., ge=1, le=400000)
    up_mbps: int = Field(..., ge=1, le=400000)
    cost: int = Field(1, ge=0, le=1000)
    metered: bool = False
    priority: int = Field(100, ge=0, le=65535)
    weight: Optional[int] = Field(None, ge=1, le=1000)   # default derived from capacity
    health_profile: Optional[str] = None                 # probe_set id
    failover_group: Optional[str] = None
    lb_group: Optional[str] = None
    nat_policy: str = Field("MASQUERADE", regex=r"^(MASQUERADE|SNAT_POOL|NONE)\Z")
    enabled: bool = True
    maintenance: bool = False
    drain: bool = False
    manual_override: bool = False

    _n = validator("name", allow_reuse=True)(_name)
    _c = validator("ipv4_address", "delegated_prefix", allow_reuse=True)(_cidr)

    @validator("interface")
    def ifn(cls, v):
        if not IFNAME_RE.match(v):
            raise ValueError("invalid interface name")
        return v

    @validator("additional_blocks", "ipv6_addresses", each_item=True)
    def blocks(cls, v):
        ipaddress.ip_network(v, strict=False) if "/" in v else ipaddress.ip_address(v)
        return v

    @root_validator(skip_on_failure=True)
    def shape(cls, v):
        if v["ipv4_mode"] == "STATIC" and not (v.get("ipv4_address") and v.get("ipv4_gateway")):
            raise ValueError("STATIC requer ipv4_address e ipv4_gateway")
        if v.get("ipv4_gateway"):
            if ipaddress.ip_address(v["ipv4_gateway"]).version != 4:
                raise ValueError("ipv4_gateway deve ser IPv4")
        if v["mss_policy"] == "CUSTOM" and not v.get("mss_value"):
            raise ValueError("MSS CUSTOM requer mss_value")
        return v


class Hysteresis(Strict):
    fail_threshold: int = Field(3, ge=1, le=100)      # consecutive failed rounds -> DOWN
    success_threshold: int = Field(5, ge=1, le=100)   # consecutive good rounds -> RECOVERING
    hold_down_s: int = Field(60, ge=0, le=86400)
    recovery_delay_s: int = Field(60, ge=0, le=86400)
    min_stable_s: int = Field(120, ge=0, le=86400)
    flap_limit: int = Field(4, ge=1, le=100)          # transitions in flap_window -> QUARANTINED
    flap_window_s: int = Field(600, ge=10, le=86400)


class LinkGroup(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    kind: str = Field("FAILOVER", regex=r"^(FAILOVER|LOAD_BALANCE|SDWAN)\Z")
    members: List[str] = []                           # wan_link ids, ordered (static priority)
    mode: str = Field("STATIC_PRIORITY", regex=r"^(STATIC_PRIORITY|DYNAMIC_QUALITY)\Z")
    lb_method: str = Field("WEIGHTED_PER_FLOW", regex=r"^(WEIGHTED_PER_FLOW|ECMP|POLICY_BASED|APPLICATION_AWARE)\Z")
    hysteresis: Hysteresis = Hysteresis()
    _n = validator("name", allow_reuse=True)(_name)


class Vlan(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    parent: str
    vlan_id: int = Field(..., ge=1, le=4094)
    mtu: int = Field(1500, ge=576, le=9216)
    zone: Optional[str] = None
    ipv4: Optional[str] = None
    ipv6: Optional[str] = None
    dhcp: bool = False
    description: str = ""
    _n = validator("name", allow_reuse=True)(_name)
    _c = validator("ipv4", "ipv6", allow_reuse=True)(_cidr)


class Trunk(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    interface: str
    allowed: List[str] = []           # "10", "100-120"
    native_vlan: Optional[int] = Field(None, ge=1, le=4094)
    _n = validator("name", allow_reuse=True)(_name)

    @validator("allowed", each_item=True)
    def rng(cls, v):
        a, _, b = v.partition("-")
        lo, hi = int(a), int(b or a)
        if not 1 <= lo <= hi <= 4094:
            raise ValueError("VLAN range 1-4094")
        return v


class LanNetwork(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    interface: str
    vlan_id: Optional[int] = Field(None, ge=1, le=4094)
    zone: Optional[str] = None
    ipv4_cidr: Optional[str] = None   # gateway address/prefix, e.g. 10.110.0.1/24
    ipv6_prefix: Optional[str] = None
    mtu: int = Field(1500, ge=576, le=9216)
    dhcp_mode: str = Field("NONE", regex=r"^(NONE|SERVER|RELAY)\Z")
    ra_mode: str = Field("NONE", regex=r"^(NONE|SLAAC|STATEFUL|SLAAC_RDNSS)\Z")
    dns_mode: str = Field("FIREWALL", regex=r"^(FIREWALL|UPSTREAM|CUSTOM)\Z")
    description: str = ""
    _n = validator("name", allow_reuse=True)(_name)
    _c = validator("ipv4_cidr", allow_reuse=True)(_cidr)


class Bond(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    members: List[str]
    mode: str = Field("active-backup", regex=r"^(active-backup|802.3ad|balance-xor|balance-rr|broadcast|balance-tlb|balance-alb)\Z")
    mtu: int = Field(1500, ge=576, le=9216)
    _n = validator("name", allow_reuse=True)(_name)


class Probe(Strict):
    kind: str = Field(..., regex=r"^(ICMP|TCP_CONNECT|DNS_QUERY|HTTPS_HEAD|UDP)\Z")
    target: str                        # IP or FQDN
    port: Optional[int] = Field(None, ge=1, le=65535)
    query_name: Optional[str] = None   # DNS_QUERY
    expected_status: Optional[int] = Field(None, ge=100, le=599)
    timeout_ms: int = Field(1000, ge=50, le=10000)
    weight: int = Field(1, ge=1, le=100)
    role: str = Field("INTERNET", regex=r"^(GATEWAY|INTERNET|DNS|SERVICE)\Z")


class ProbeSet(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    probes: List[Probe] = []
    quorum_up: int = Field(4, ge=1)
    quorum_degraded: int = Field(3, ge=1)
    interval_s: int = Field(10, ge=2, le=3600)
    jitter_pct: int = Field(20, ge=0, le=50)
    _n = validator("name", allow_reuse=True)(_name)

    @root_validator(skip_on_failure=True)
    def q(cls, v):
        if v["probes"] and not (v["quorum_degraded"] <= v["quorum_up"] <= len(v["probes"])):
            raise ValueError("requer quorum_degraded <= quorum_up <= nº de probes")
        if v["probes"] and len({p.role for p in v["probes"] if p.role == "INTERNET"}) and \
                sum(1 for p in v["probes"] if p.role in ("INTERNET", "DNS")) < 2:
            raise ValueError("nunca depender de um único alvo externo (mínimo 2 alvos INTERNET/DNS)")
        return v


class QualityProfile(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    max_latency_ms: float = Field(150, gt=0)
    max_loss_pct: float = Field(1.0, ge=0, le=100)
    max_jitter_ms: float = Field(30, gt=0)
    min_availability_pct: float = Field(99.0, ge=0, le=100)
    steering: str = Field("BEST_QUALITY", regex=r"^(BEST_QUALITY|LOW_LATENCY|LOW_LOSS|LOW_JITTER|CHEAPEST|HIGH_BANDWIDTH|MOST_STABLE|SPECIFIC_WAN|WAN_GROUP)\Z")
    weights: dict = {"availability": 35, "latency": 20, "loss": 20, "jitter": 15, "application": 10}
    _n = validator("name", allow_reuse=True)(_name)

    @validator("weights")
    def w(cls, v):
        allowed = {"availability", "latency", "loss", "jitter", "application"}
        if set(v) - allowed or any((not isinstance(x, (int, float))) or x < 0 for x in v.values()) or sum(v.values()) <= 0:
            raise ValueError("pesos inválidos")
        return v


class SdwanPolicy(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    enabled: bool = True
    src_zones: List[str] = []
    src_addrs: List[str] = []
    dst_addrs: List[str] = []
    services: List[str] = []
    profile: Optional[str] = None      # quality profile name
    preference: str = Field("BEST_QUALITY", regex=r"^(BEST_QUALITY|LOW_LATENCY|LOW_LOSS|LOW_JITTER|CHEAPEST|HIGH_BANDWIDTH|MOST_STABLE|SPECIFIC_WAN|WAN_GROUP)\Z")
    specific_link: Optional[str] = None
    group: Optional[str] = None
    fallback: List[str] = []           # ordered wan_link ids
    description: str = ""
    _n = validator("name", allow_reuse=True)(_name)


DEFAULT_PROFILES = [
    dict(name="REALTIME_VIDEO", max_latency_ms=150, max_loss_pct=1, max_jitter_ms=30, min_availability_pct=99.5, steering="LOW_JITTER",
         weights={"availability": 25, "latency": 20, "loss": 25, "jitter": 25, "application": 5}),
    dict(name="VOICE", max_latency_ms=150, max_loss_pct=1, max_jitter_ms=20, min_availability_pct=99.5, steering="LOW_JITTER"),
    dict(name="COLLABORATION", max_latency_ms=200, max_loss_pct=2, max_jitter_ms=40, steering="BEST_QUALITY"),
    dict(name="WEB", max_latency_ms=300, max_loss_pct=3, max_jitter_ms=100, steering="BEST_QUALITY"),
    dict(name="DNS", max_latency_ms=100, max_loss_pct=2, max_jitter_ms=50, steering="LOW_LATENCY"),
    dict(name="BULK_TRANSFER", max_latency_ms=1000, max_loss_pct=5, max_jitter_ms=500, min_availability_pct=95, steering="CHEAPEST",
         weights={"availability": 40, "latency": 5, "loss": 30, "jitter": 5, "application": 20}),
    dict(name="CRITICAL_BUSINESS", max_latency_ms=200, max_loss_pct=0.5, max_jitter_ms=50, min_availability_pct=99.9, steering="MOST_STABLE"),
    dict(name="BACKGROUND", max_latency_ms=2000, max_loss_pct=10, max_jitter_ms=1000, min_availability_pct=90, steering="CHEAPEST"),
]
