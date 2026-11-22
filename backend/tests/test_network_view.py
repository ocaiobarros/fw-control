"""REQ P1-09..P1-15: zonas inferidas, WANs, redes internas, DHCP/DNS, interceptação :53, link-watch legado."""
from fwcontrol.network_view import build, parse_link_watch, parse_listeners

IFS = [
    {"name": "lo", "flags": ["LOOPBACK", "UP", "LOWER_UP"], "ipv4": ["127.0.0.1/8"]},
    {"name": "enp1s0", "flags": ["NO-CARRIER", "BROADCAST", "UP"], "ipv4": [], "mtu": 1500},
    {"name": "enp3s0", "flags": ["UP", "LOWER_UP"], "ipv4": ["192.0.2.36/24"], "mtu": 1500},
    {"name": "enp4s0", "flags": ["UP", "LOWER_UP"], "ipv4": ["172.16.0.1/23"], "mtu": 1500},
    {"name": "enp4s0.20", "flags": ["UP", "LOWER_UP"], "ipv4": ["172.16.20.1/24"], "vlan_id": 20, "parent": "enp4s0"},
    {"name": "tun0", "flags": ["UP", "LOWER_UP"], "ipv4": ["192.168.50.1/24"], "kind": "tun"},
    {"name": "tailscale0", "flags": ["UP", "LOWER_UP"], "ipv4": ["100.109.137.40/32"]},
]
ROUTES = [{"dst": "default", "gateway": "192.0.2.1", "dev": "enp3s0", "protocol": "dhcp", "metric": 100},
          {"dst": "192.0.2.0/24", "dev": "enp3s0", "protocol": "dhcp"}]
RULES = [{"action": "REDIRECT", "dport": ["53"], "iif": ["enp4s0,enp4s0.20"], "proto": "tcp,udp", "table": "mooo_emerg", "chain": "emerg_pre", "order": 2}]
LISTEN = parse_listeners("UNCONN 0 0 0.0.0.0:67 0.0.0.0:*\nUNCONN 0 0 172.16.0.1:53 0.0.0.0:*\nUNCONN 0 0 172.16.20.1:53 0.0.0.0:*\n")
SVC = {"unbound.service": "active", "link-watch-inframais.service": "inactive"}


def _v(lw=None, cron=None):
    return build(IFS, ROUTES, RULES, LISTEN, SVC, lw or {"present": False}, cron)


def test_zones_inferred_with_evidence():
    z = {x["name"]: x for x in _v()["zones"]}
    assert z["WAN"]["interfaces"] == ["enp3s0"] and "rota default" in z["WAN"]["evidence"][0]
    assert z["LAN"]["prefixes"] == ["172.16.0.0/23"] and z["VLAN20"]["interfaces"] == ["enp4s0.20"]
    assert z["VPN"]["interfaces"] == ["tun0"] and z["TAILSCALE"]["interfaces"] == ["tailscale0"]
    assert all(x["inferred"] for x in z.values())


def test_wan_and_down_interface_explained():
    v = _v()
    w = v["wans"][0]
    assert w["interface"] == "enp3s0" and w["gateway"] == "192.0.2.1" and w["address_source"] == "DHCP" and w["status"] == "UP"
    u = {x["interface"]: x for x in v["unassigned"]}
    assert u["enp1s0"]["status"] == "DOWN" and u["enp1s0"]["down_reason"].startswith("carrier down")


def test_internal_networks_dns_dhcp_and_interception():
    nets = {n["cidr"]: n for n in _v()["internal"]}
    assert nets["172.16.0.0/23"]["dns_provider"] == "unbound" and nets["172.16.0.0/23"]["dns_intercepted"] is True
    assert nets["172.16.20.0/24"]["zone"] == "VLAN20"
    assert nets["192.168.50.0/24"]["zone"] == "VPN" and nets["192.168.50.0/24"]["dns_intercepted"] is False
    assert "0.0.0.0:67" in nets["172.16.0.0/23"]["dhcp_scope"]


def test_link_watch_dormant_never_executed():
    lw = parse_link_watch("#!/bin/bash\n# INFRAMAIS — link-watch: failover WAN1 <-> WAN2\nWAN2=enp1s0\nip rule add from x table 102\n")
    v = _v({**lw}, [])
    assert v["link_watch"]["present"] and "enp1s0" in v["link_watch"]["interfaces"]
    assert v["link_watch"]["status"].startswith("dormant") and v["link_watch"]["summary"][0].startswith("INFRAMAIS")
    # interface referenciada pelo script e sem endereço passa a ser candidata a WAN (evidência = script)
    assert any(w["interface"] == "enp1s0" and w["legacy_link_watch"] and w["status"] == "DOWN" for w in v["wans"])


def test_dhcp_process_outside_systemd_is_flagged(tmp_path):
    from fwcontrol.collector import discover_daemons
    p = tmp_path / "proc" / "4242"
    p.mkdir(parents=True)
    (p / "comm").write_text("dhcpd\n")
    (p / "cmdline").write_bytes(b"dhcpd\x00-4\x00-q\x00-cf\x00/etc/dhcp/dhcpd.conf.emerg-wifi\x00")
    (p / "cgroup").write_text("0::/user.slice/user-1000.slice/session-7545.scope\n")
    d = discover_daemons(str(tmp_path / "proc"))
    assert d == [{"pid": 4242, "name": "dhcpd", "role": "DHCP", "cmdline": "dhcpd -4 -q -cf /etc/dhcp/dhcpd.conf.emerg-wifi",
                  "unit": "session-7545.scope", "outside_service": True}]
    v = build(IFS, ROUTES, RULES, LISTEN, SVC, {"present": False}, None, d)
    assert v["dhcp"]["process"] == "dhcpd" and v["dhcp"]["config"] == "/etc/dhcp/dhcpd.conf.emerg-wifi" and v["dhcp"]["outside_service"] is True
    assert "dhcpd em 0.0.0.0:67" in {n["cidr"]: n for n in v["internal"]}["172.16.0.0/23"]["dhcp_scope"]
