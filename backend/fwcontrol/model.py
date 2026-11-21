"""Canonical configuration model (product-level, vendor neutral)."""
from __future__ import annotations

import ipaddress
import re
import uuid
from enum import Enum
from typing import Dict, List, Optional, Tuple

from pydantic import BaseModel, Field, root_validator, validator

NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.\- ]{0,62}\Z")
IFNAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.@\-]{0,14}\*?\Z")
SELF_ZONE = "SELF"  # pseudo-zone: the firewall itself (input/output hooks)


def new_id() -> str:
    return str(uuid.uuid4())


ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}\Z")
MAX_LIST = 256          # per-field list cap (zones/objects/services/ports referenced by one item)


class Strict(BaseModel):
    class Config:
        extra = "forbid"
        validate_assignment = True
        use_enum_values = True

    @root_validator(pre=True)
    def _guard(cls, values):
        """ids are opaque tokens (review #6) and every list field is bounded (review #5)."""
        if isinstance(values, dict):
            v = values.get("id")
            if v is not None and (not isinstance(v, str) or not ID_RE.match(v)):
                raise ValueError("id inválido (permitido: letras, dígitos, _ e -, até 64)")
            for k, x in values.items():
                if isinstance(x, list) and len(x) > MAX_LIST and cls.__name__ != "ConfigDocument":
                    raise ValueError(f"{k}: no máximo {MAX_LIST} itens")
        return values


def _name(v: str) -> str:
    if not NAME_RE.match(v or ""):
        raise ValueError("invalid name (1-63 chars, letters/digits/_ . - space)")
    return v


# ---------------------------------------------------------------- zones
class AntiSpoof(str, Enum):
    OFF = "OFF"
    LOOSE = "LOOSE"
    STRICT = "STRICT"
    POLICY_BASED = "POLICY_BASED"


class Zone(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    description: str = ""
    interfaces: List[str] = []
    antispoof: AntiSpoof = AntiSpoof.OFF

    _n = validator("name", allow_reuse=True)(_name)

    @validator("name")
    def not_self(cls, v):
        if v.upper() == SELF_ZONE:
            raise ValueError("SELF is reserved for the firewall itself")
        return v

    @validator("interfaces", each_item=True)
    def ifname(cls, v):
        if not IFNAME_RE.match(v):
            raise ValueError(f"invalid interface name {v!r}")
        return v


# ---------------------------------------------------------------- address objects
class AddrKind(str, Enum):
    HOST = "HOST"
    NETWORK = "NETWORK"
    RANGE = "RANGE"
    FQDN = "FQDN"
    ASN = "ASN"
    GEO = "GEO"


FQDN_RE = re.compile(r"^(?=.{1,253}\Z)([A-Za-z0-9]([A-Za-z0-9\-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}\.?\Z")


class AddressObject(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    kind: AddrKind
    value: str
    description: str = ""

    _n = validator("name", allow_reuse=True)(_name)

    @root_validator(skip_on_failure=True)
    def check_value(cls, values):
        k, v = values["kind"], values["value"].strip()
        if k == "HOST":
            ipaddress.ip_address(v)
        elif k == "NETWORK":
            ipaddress.ip_network(v, strict=True)
        elif k == "RANGE":
            a, _, b = v.partition("-")
            ia, ib = ipaddress.ip_address(a.strip()), ipaddress.ip_address(b.strip())
            if ia.version != ib.version or int(ia) > int(ib):
                raise ValueError("invalid range")
        elif k == "FQDN":
            if not FQDN_RE.match(v):
                raise ValueError("invalid FQDN")
        elif k == "ASN":
            if not re.match(r"^(AS)?\d{1,10}\Z", v, re.I) or int(v.upper().lstrip("AS")) > 4294967295:
                raise ValueError("invalid ASN")
        elif k == "GEO":
            if not re.match(r"^[A-Z]{2}\Z", v):
                raise ValueError("GEO must be ISO 3166-1 alpha-2")
        values["value"] = v
        return values

    # --- helpers used by compiler/simulator/analyzer
    def static_networks(self) -> Optional[List[ipaddress._BaseNetwork]]:
        """Concrete networks, or None when the object is dynamic (FQDN/ASN/GEO)."""
        if self.kind == "HOST":
            ip = ipaddress.ip_address(self.value)
            return [ipaddress.ip_network(f"{ip}/{ip.max_prefixlen}")]
        if self.kind == "NETWORK":
            return [ipaddress.ip_network(self.value)]
        if self.kind == "RANGE":
            a, _, b = self.value.partition("-")
            return list(ipaddress.summarize_address_range(ipaddress.ip_address(a.strip()), ipaddress.ip_address(b.strip())))
        return None

    def families(self) -> set:
        nets = self.static_networks()
        if nets is None:
            return {4, 6}
        return {n.version for n in nets}


class AddressGroup(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    members: List[str] = []
    description: str = ""
    _n = validator("name", allow_reuse=True)(_name)


# ---------------------------------------------------------------- services
class Proto(str, Enum):
    TCP = "TCP"
    UDP = "UDP"
    ICMP = "ICMP"
    ICMPV6 = "ICMPV6"
    PROTO = "PROTO"


ICMP_TYPES = {"echo-reply", "destination-unreachable", "source-quench", "redirect", "echo-request",
              "router-advertisement", "router-solicitation", "time-exceeded", "parameter-problem",
              "timestamp-request", "timestamp-reply", "info-request", "info-reply",
              "address-mask-request", "address-mask-reply"}
ICMPV6_TYPES = {"destination-unreachable", "packet-too-big", "time-exceeded", "parameter-problem",
                "echo-request", "echo-reply", "mld-listener-query", "mld-listener-report",
                "mld-listener-done", "nd-router-solicit", "nd-router-advert", "nd-neighbor-solicit",
                "nd-neighbor-advert", "nd-redirect", "router-renumbering", "ind-neighbor-solicit",
                "ind-neighbor-advert", "mld2-listener-report"}


class PortRange(Strict):
    start: int = Field(..., ge=0, le=65535)
    end: int = Field(..., ge=0, le=65535)

    @root_validator(skip_on_failure=True)
    def order(cls, v):
        if v["start"] > v["end"]:
            raise ValueError("port range start > end")
        return v

    def covers(self, other: "PortRange") -> bool:
        return self.start <= other.start and other.end <= self.end

    def render(self) -> str:
        return str(self.start) if self.start == self.end else f"{self.start}-{self.end}"


class ServiceObject(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    protocol: Proto
    ports: List[PortRange] = []          # destination ports; empty = any
    src_ports: List[PortRange] = []
    icmp_types: List[str] = []           # empty = any type
    proto_number: Optional[int] = Field(None, ge=0, le=255)
    description: str = ""

    _n = validator("name", allow_reuse=True)(_name)

    @root_validator(skip_on_failure=True)
    def consistency(cls, v):
        p = v["protocol"]
        if p in ("ICMP", "ICMPV6", "PROTO") and (v["ports"] or v["src_ports"]):
            raise ValueError("ports only valid for TCP/UDP")
        if p == "PROTO" and v.get("proto_number") is None:
            raise ValueError("PROTO requires proto_number")
        if p != "PROTO" and v.get("proto_number") is not None:
            raise ValueError("proto_number only valid with PROTO")
        allowed = ICMP_TYPES if p == "ICMP" else ICMPV6_TYPES if p == "ICMPV6" else set()
        for t in v["icmp_types"]:
            if p not in ("ICMP", "ICMPV6"):
                raise ValueError("icmp_types only valid for ICMP/ICMPV6")
            if t not in allowed:
                raise ValueError(f"unknown {p} type {t!r}")
        return v

    def families(self) -> set:
        return {4} if self.protocol == "ICMP" else {6} if self.protocol == "ICMPV6" else {4, 6}


class ServiceGroup(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    members: List[str] = []
    description: str = ""
    _n = validator("name", allow_reuse=True)(_name)


# ---------------------------------------------------------------- policies
class Action(str, Enum):
    ACCEPT = "ACCEPT"
    DROP = "DROP"
    REJECT = "REJECT"
    LOG = "LOG"              # log and continue (non-terminal)
    RATE_LIMIT = "RATE_LIMIT"  # accept up to rate, drop excess (terminal)


TERMINAL_ACTIONS = {"ACCEPT", "DROP", "REJECT", "RATE_LIMIT"}


class RateLimit(Strict):
    rate: int = Field(..., ge=1, le=10_000_000)
    per: str = Field("second", regex=r"^(second|minute|hour)\Z")
    burst: int = Field(5, ge=1, le=1_000_000)


class Schedule(Strict):
    days: List[int] = []            # 0=Mon..6=Sun; empty = every day
    start: str = "00:00"
    end: str = "23:59"

    @validator("start", "end")
    def hhmm(cls, v):
        if not re.match(r"^([01]\d|2[0-3]):[0-5]\d\Z", v):
            raise ValueError("time must be HH:MM")
        return v

    @validator("days", each_item=True)
    def day(cls, v):
        if not 0 <= v <= 6:
            raise ValueError("day 0..6")
        return v


class FirewallPolicy(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    enabled: bool = True
    src_zones: List[str] = []       # zone names; empty = any; "SELF" allowed
    dst_zones: List[str] = []
    src_addrs: List[str] = []       # object/group ids; empty = any
    dst_addrs: List[str] = []
    services: List[str] = []        # service/group ids; empty = any
    schedule: Optional[Schedule] = None
    action: Action
    rate_limit: Optional[RateLimit] = None
    log: bool = False
    nat_behavior: str = ""          # informational link to NAT rules
    qos_class: Optional[str] = Field(None, regex=r"^(PROTECTED|NORMAL|CONSTRAINED)\Z")
    security_profile: Optional[str] = None
    description: str = ""
    tags: List[str] = []
    owner: str = ""
    created_by: str = ""
    modified_by: str = ""
    created_at: str = ""
    updated_at: str = ""

    _n = validator("name", allow_reuse=True)(_name)

    @root_validator(skip_on_failure=True)
    def rate(cls, v):
        if v["action"] == "RATE_LIMIT" and not v.get("rate_limit"):
            raise ValueError("RATE_LIMIT requires rate_limit")
        return v


# ---------------------------------------------------------------- NAT
class NatKind(str, Enum):
    SNAT = "SNAT"
    MASQUERADE = "MASQUERADE"
    DNAT = "DNAT"
    PORT_FORWARD = "PORT_FORWARD"
    ONE_TO_ONE = "ONE_TO_ONE"
    REDIRECT = "REDIRECT"


class NatRule(Strict):
    id: str = Field(default_factory=new_id)
    name: str
    enabled: bool = True
    kind: NatKind
    family: int = Field(4, ge=4, le=6)
    in_zones: List[str] = []        # DNAT/PORT_FORWARD/REDIRECT/ONE_TO_ONE ingress
    out_zones: List[str] = []       # SNAT/MASQUERADE/ONE_TO_ONE egress
    src_addrs: List[str] = []
    dst_addrs: List[str] = []
    service: Optional[str] = None   # single service object id (DNAT/PF/REDIRECT)
    translate_addr: Optional[str] = None
    translate_port: Optional[int] = Field(None, ge=1, le=65535)
    hairpin_zones: List[str] = []   # zones that may reach a DNAT through the public address
    description: str = ""
    tags: List[str] = []

    _n = validator("name", allow_reuse=True)(_name)

    @validator("family")
    def fam(cls, v):
        if v not in (4, 6):
            raise ValueError("family must be 4 or 6")
        return v

    @root_validator(skip_on_failure=True)
    def shape(cls, v):
        k = v["kind"]
        if k in ("SNAT", "DNAT", "PORT_FORWARD", "ONE_TO_ONE"):
            if not v.get("translate_addr"):
                raise ValueError(f"{k} requires translate_addr")
            ip = ipaddress.ip_address(v["translate_addr"])
            if ip.version != v["family"]:
                raise ValueError("translate_addr family mismatch")
        if k == "REDIRECT" and not v.get("translate_port"):
            raise ValueError("REDIRECT requires translate_port")
        if k in ("PORT_FORWARD", "REDIRECT") and not v.get("service"):
            raise ValueError(f"{k} requires a TCP/UDP service")
        if k in ("SNAT", "MASQUERADE") and not v["out_zones"]:
            raise ValueError(f"{k} requires out_zones")
        if k in ("DNAT", "PORT_FORWARD", "REDIRECT", "ONE_TO_ONE") and not v["in_zones"]:
            raise ValueError(f"{k} requires in_zones")
        if k == "ONE_TO_ONE" and len(v["dst_addrs"]) != 1:
            raise ValueError("ONE_TO_ONE requires exactly one public address object in dst_addrs")
        return v


# ---------------------------------------------------------------- routes / settings / document
class Route(Strict):
    id: str = Field(default_factory=new_id)
    dst: str
    dev: Optional[str] = None
    gateway: Optional[str] = None
    table: str = "main"
    metric: int = 0

    @validator("dst")
    def dst_ok(cls, v):
        if v == "default":
            return v
        ipaddress.ip_network(v, strict=False)
        return v


class ManagementAccess(Strict):
    zone: str
    service: str        # service object id
    src_addrs: List[str] = []


class Settings(Strict):
    input_default: str = Field("DROP", regex=r"^(DROP|REJECT|ACCEPT)\Z")
    forward_default: str = Field("DROP", regex=r"^(DROP|REJECT|ACCEPT)\Z")
    output_default: str = Field("ACCEPT", regex=r"^(DROP|ACCEPT)\Z")
    drop_invalid: bool = True
    icmpv6_essentials: bool = True       # RFC 4890 sec. 4.3/4.4
    icmpv4_essentials: bool = True
    log_rate_per_second: int = Field(5, ge=1, le=10000)
    log_default_drop: bool = True
    management: List[ManagementAccess] = []
    interface_addresses: Dict[str, List[str]] = {}   # ifname -> CIDRs (for simulator / lockout)


class ConfigDocument(Strict):
    schema_version: int = 1
    site_id: str = "local"
    node_id: str = "local"
    zones: List[Zone] = []
    address_objects: List[AddressObject] = []
    address_groups: List[AddressGroup] = []
    services: List[ServiceObject] = []
    service_groups: List[ServiceGroup] = []
    policies: List[FirewallPolicy] = []
    nat: List[NatRule] = []
    routes: List[Route] = []
    settings: Settings = Settings()
    # NETWORK ORCHESTRATION & SD-WAN PLANE (candidate only)
    wan_links: List["WanLink"] = []
    link_groups: List["LinkGroup"] = []
    vlans: List["Vlan"] = []
    trunks: List["Trunk"] = []
    lan_networks: List["LanNetwork"] = []
    bonds: List["Bond"] = []
    probe_sets: List["ProbeSet"] = []
    quality_profiles: List["QualityProfile"] = []
    sdwan_policies: List["SdwanPolicy"] = []

    @root_validator(pre=True)
    def _caps(cls, values):
        caps = {"zones": 1000, "address_objects": 20000, "address_groups": 5000, "services": 5000, "service_groups": 2000,
                "policies": 5000, "nat": 2000, "routes": 10000, "wan_links": 2000, "link_groups": 500, "vlans": 4094,
                "trunks": 1000, "lan_networks": 4094, "bonds": 256, "probe_sets": 1000, "quality_profiles": 100,
                "sdwan_policies": 2000}
        for k, n in caps.items():
            if isinstance(values.get(k), list) and len(values[k]) > n:
                raise ValueError(f"{k}: no máximo {n} itens")
        return values

    @root_validator(skip_on_failure=True)
    def unique_names(cls, v):
        for coll in ("zones", "address_objects", "address_groups", "services", "service_groups", "policies", "nat",
                     "wan_links", "link_groups", "vlans", "trunks", "lan_networks", "bonds", "probe_sets",
                     "quality_profiles", "sdwan_policies"):
            names = [x.name for x in v.get(coll, [])]
            ids = [x.id for x in v.get(coll, [])]
            dup = {n for n in names if names.count(n) > 1}
            if dup:
                raise ValueError(f"duplicate names in {coll}: {sorted(dup)}")
            if len(set(ids)) != len(ids):
                raise ValueError(f"duplicate ids in {coll}")
        return v

    # ---- lookups
    def zone_by_name(self, name: str) -> Optional[Zone]:
        return next((z for z in self.zones if z.name == name), None)

    def zone_of_iface(self, ifname: str) -> Optional[str]:
        for z in self.zones:
            for i in z.interfaces:
                if i == ifname or (i.endswith("*") and ifname.startswith(i[:-1])):
                    return z.name
        return None

    def resolve_addrs(self, ids: List[str], _seen=None) -> List[AddressObject]:
        objs = {o.id: o for o in self.address_objects}
        groups = {g.id: g for g in self.address_groups}
        out, seen = [], _seen or set()
        for i in ids:
            if i in seen:
                continue
            seen.add(i)
            if i in objs:
                out.append(objs[i])
            elif i in groups:
                out.extend(self.resolve_addrs(groups[i].members, seen))
            else:
                raise KeyError(f"unknown address object/group {i}")
        return out

    def resolve_services(self, ids: List[str], _seen=None) -> List[ServiceObject]:
        objs = {o.id: o for o in self.services}
        groups = {g.id: g for g in self.service_groups}
        out, seen = [], _seen or set()
        for i in ids:
            if i in seen:
                continue
            seen.add(i)
            if i in objs:
                out.append(objs[i])
            elif i in groups:
                out.extend(self.resolve_services(groups[i].members, seen))
            else:
                raise KeyError(f"unknown service/group {i}")
        return out


class ConfigState(str, Enum):
    OBSERVED = "OBSERVED"
    IMPORTED = "IMPORTED"
    CANDIDATE = "CANDIDATE"
    STAGED = "STAGED"
    RUNNING = "RUNNING"
    LAST_KNOWN_GOOD = "LAST_KNOWN_GOOD"
    ROLLED_BACK = "ROLLED_BACK"
    FAILED = "FAILED"


from .network import (Bond, LanNetwork, LinkGroup, ProbeSet, QualityProfile, SdwanPolicy, Trunk,  # noqa: E402
                      Vlan, WanLink)

ConfigDocument.update_forward_refs(WanLink=WanLink, LinkGroup=LinkGroup, Vlan=Vlan, Trunk=Trunk, LanNetwork=LanNetwork,
                                   Bond=Bond, ProbeSet=ProbeSet, QualityProfile=QualityProfile, SdwanPolicy=SdwanPolicy)
COLLECTIONS = {"zones": Zone, "address_objects": AddressObject, "address_groups": AddressGroup, "services": ServiceObject,
               "service_groups": ServiceGroup, "policies": FirewallPolicy, "nat": NatRule, "routes": Route,
               "wan_links": WanLink, "link_groups": LinkGroup, "vlans": Vlan, "trunks": Trunk, "lan_networks": LanNetwork,
               "bonds": Bond, "probe_sets": ProbeSet, "quality_profiles": QualityProfile, "sdwan_policies": SdwanPolicy}
