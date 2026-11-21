"""Sample canonical documents (LAB topology). Used by tests, LAB and UI demo."""
from .model import (AddressObject, ConfigDocument, FirewallPolicy, ManagementAccess, NatRule, PortRange,
                    Route, ServiceObject, Settings, Zone, RateLimit)


def lab_document() -> ConfigDocument:
    """Mirrors the LAB topology: ns-wan / ns-fw / ns-lan / ns-dmz."""
    z = [Zone(name="WAN", interfaces=["wan0"], antispoof="LOOSE"),
         Zone(name="LAN", interfaces=["lan0"], antispoof="STRICT"),
         Zone(name="DMZ", interfaces=["dmz0"], antispoof="STRICT"),
         Zone(name="MGMT", interfaces=["mgmt0"])]
    a = {k: AddressObject(name=k, kind=kind, value=v) for k, kind, v in [
        ("lan-net", "NETWORK", "10.10.0.0/24"),
        ("lan-net6", "NETWORK", "fd10:10::/64"),
        ("dmz-net", "NETWORK", "10.20.0.0/24"),
        ("dmz-web", "HOST", "10.20.0.10"),
        ("dmz-web6", "HOST", "fd20:20::10"),
        ("fw-wan", "HOST", "203.0.113.2"),
        ("blocked-ext", "NETWORK", "198.51.100.0/24"),
    ]}
    s = {k: ServiceObject(name=k, **kw) for k, kw in [
        ("ssh", dict(protocol="TCP", ports=[PortRange(start=22, end=22)])),
        ("https", dict(protocol="TCP", ports=[PortRange(start=443, end=443)])),
        ("http", dict(protocol="TCP", ports=[PortRange(start=80, end=80)])),
        ("dns-udp", dict(protocol="UDP", ports=[PortRange(start=53, end=53)])),
        ("dns-tcp", dict(protocol="TCP", ports=[PortRange(start=53, end=53)])),
        ("ping", dict(protocol="ICMP", icmp_types=["echo-request"])),
        ("ping6", dict(protocol="ICMPV6", icmp_types=["echo-request"])),
        ("torrent", dict(protocol="TCP", ports=[PortRange(start=6881, end=6999)])),
    ]}
    P = lambda **kw: FirewallPolicy(**kw)
    policies = [
        P(name="mgmt-ssh", src_zones=["MGMT", "LAN"], dst_zones=["SELF"], services=[s["ssh"].id], action="ACCEPT"),
        P(name="ping-fw", src_zones=["LAN", "DMZ", "MGMT"], dst_zones=["SELF"], services=[s["ping"].id, s["ping6"].id], action="ACCEPT"),
        P(name="dns-fw", src_zones=["LAN"], dst_zones=["SELF"], services=[s["dns-udp"].id, s["dns-tcp"].id], action="ACCEPT"),
        P(name="block-torrent", src_zones=["LAN"], dst_zones=["WAN"], services=[s["torrent"].id], action="DROP", log=True),
        P(name="block-ext", src_zones=["LAN"], dst_zones=["WAN"], dst_addrs=[a["blocked-ext"].id], action="REJECT"),
        P(name="lan-internet", src_zones=["LAN"], dst_zones=["WAN"], src_addrs=[a["lan-net"].id, a["lan-net6"].id], action="ACCEPT"),
        P(name="lan-dmz-web", src_zones=["LAN"], dst_zones=["DMZ"], dst_addrs=[a["dmz-web"].id, a["dmz-web6"].id],
          services=[s["http"].id, s["https"].id], action="ACCEPT", qos_class="PROTECTED"),
        P(name="wan-dmz-web", src_zones=["WAN"], dst_zones=["DMZ"], dst_addrs=[a["dmz-web"].id, a["dmz-web6"].id],
          services=[s["https"].id], action="RATE_LIMIT", rate_limit=RateLimit(rate=200, per="second", burst=400)),
        P(name="dmz-out", src_zones=["DMZ"], dst_zones=["WAN"], services=[s["dns-udp"].id, s["https"].id], action="ACCEPT"),
    ]
    nat = [
        NatRule(name="lan-masq", kind="MASQUERADE", out_zones=["WAN"], src_addrs=[a["lan-net"].id]),
        NatRule(name="dmz-masq", kind="MASQUERADE", out_zones=["WAN"], src_addrs=[a["dmz-net"].id]),
        NatRule(name="pf-web", kind="PORT_FORWARD", in_zones=["WAN"], dst_addrs=[a["fw-wan"].id],
                service=s["https"].id, translate_addr="10.20.0.10", translate_port=443, hairpin_zones=["LAN"]),
    ]
    routes = [Route(dst="default", gateway="203.0.113.1", dev="wan0"),
              Route(dst="203.0.113.0/30", dev="wan0"), Route(dst="10.10.0.0/24", dev="lan0"),
              Route(dst="10.20.0.0/24", dev="dmz0"), Route(dst="10.99.0.0/24", dev="mgmt0"),
              Route(dst="fd10:10::/64", dev="lan0"), Route(dst="fd20:20::/64", dev="dmz0"),
              Route(dst="2001:db8:ff::/64", dev="wan0"), Route(dst="default", gateway="2001:db8:ff::1", dev="wan0")]
    settings = Settings(
        management=[ManagementAccess(zone="MGMT", service=s["ssh"].id)],
        interface_addresses={"wan0": ["203.0.113.2/30", "2001:db8:ff::2/64"], "lan0": ["10.10.0.1/24", "fd10:10::1/64"],
                             "dmz0": ["10.20.0.1/24", "fd20:20::1/64"], "mgmt0": ["10.99.0.1/24"]})
    return ConfigDocument(zones=z, address_objects=list(a.values()), services=list(s.values()),
                          policies=policies, nat=nat, routes=routes, settings=settings)
