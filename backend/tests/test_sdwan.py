import pytest
from fwcontrol.model import ConfigDocument, AddressObject, ServiceObject, PortRange
from fwcontrol.network import WanLink, ProbeSet, Probe, LinkGroup, Vlan, SdwanPolicy, Hysteresis, LanNetwork
from fwcontrol.sdwan import (ProbeResult, evaluate_round, LinkMetrics, LinkState, quality_score, profile, rank,
                             explain_steering, validate_network, generate_plan, effective_weights)


def P(role, ok, rtt=None, ts=0.0, name="p"):
    return ProbeResult(ts, name, role, ok, rtt)


def test_quorum_blackhole_dns():
    assert evaluate_round([P("GATEWAY", True)] + [P("INTERNET", False)] * 4 + [P("DNS", False)], 4, 3).verdict == "BLACKHOLE"
    assert evaluate_round([P("INTERNET", True)] * 4 + [P("DNS", False)], 4, 3).verdict == "DNS_DEGRADED"
    assert evaluate_round([P("INTERNET", True)] * 4 + [P("DNS", True)], 4, 3).verdict == "UP"
    assert evaluate_round([P("INTERNET", True)] * 3 + [P("INTERNET", False)] * 2, 4, 3).verdict == "DEGRADED"
    assert evaluate_round([P("INTERNET", True)] * 2 + [P("INTERNET", False)] * 3, 4, 3).verdict == "DOWN"


def test_single_target_probe_set_rejected():
    with pytest.raises(Exception):
        ProbeSet(name="x", probes=[Probe(kind="ICMP", target="8.8.8.8")], quorum_up=1, quorum_degraded=1)


def test_jitter_formula_ipdv():
    m = LinkMetrics()
    for i, rtt in enumerate([10, 12, 10, 14]):
        m.add(evaluate_round([P("INTERNET", True, rtt, ts=i), P("INTERNET", True, rtt, ts=i + .1)], 2, 1))
    s = m.summary("short")
    # sequence 10,10,12,12,10,10,14,14 -> diffs 0,2,0,2,0,4,0 -> mean 8/7
    assert s["jitter_ms"] == round(8 / 7, 2) and s["latency_ms"] == 11 and s["loss_pct"] == 0


def test_hysteresis_no_flap_on_single_loss():
    h = Hysteresis(fail_threshold=3, success_threshold=2, recovery_delay_s=0, min_stable_s=20, flap_limit=10)
    st = LinkState(state="UP")
    up = evaluate_round([P("INTERNET", True, 10)] * 4, 4, 3)
    down = evaluate_round([P("INTERNET", False)] * 4, 4, 3)
    t = 0
    for r in [down, up, down, down, up]:
        t += 10
        st.feed(r, h, t)
    assert st.state == "UP"
    for _ in range(3):
        t += 10
        st.feed(down, h, t)
    assert st.state == "DOWN"
    for _ in range(2):
        t += 10
        st.feed(up, h, t)
    assert st.state == "RECOVERING"
    t += 25
    st.feed(up, h, t)
    assert st.state == "UP"


def _doc():
    ps = ProbeSet(name="core", probes=[Probe(kind="ICMP", target=t) for t in ("8.8.8.8", "1.1.1.1", "9.9.9.9")] +
                  [Probe(kind="DNS_QUERY", target="8.8.4.4", role="DNS")], quorum_up=3, quorum_degraded=2)
    a = WanLink(name="ISP-A", interface="enp1s0", ipv4_mode="STATIC", ipv4_address="200.10.10.2/30", ipv4_gateway="200.10.10.1",
                additional_blocks=["200.20.20.0/28"], down_mbps=1000, up_mbps=500, health_profile=ps.id, cost=1)
    b = WanLink(name="ISP-B", interface="enp3s0", down_mbps=500, up_mbps=250, health_profile=ps.id, cost=1)
    lte = WanLink(name="LTE", interface="wwan0", down_mbps=100, up_mbps=50, health_profile=ps.id, cost=10, metered=True)
    teams = AddressObject(name="teams-range", kind="NETWORK", value="52.112.0.0/14")
    pol = SdwanPolicy(name="realtime", dst_addrs=[teams.id], profile="REALTIME_VIDEO", preference="LOW_JITTER")
    return ConfigDocument(wan_links=[a, b, lte], probe_sets=[ps], address_objects=[teams], sdwan_policies=[pol],
                          link_groups=[LinkGroup(name="G", kind="LOAD_BALANCE", members=[a.id, b.id], lb_method="ECMP")])


def test_steering_prefers_low_jitter_and_explains():
    d = _doc()
    a, b, lte = d.wan_links
    metrics = {a.id: {"latency_ms": 15, "jitter_ms": 14, "loss_pct": 0.1, "availability_pct": 100},
               b.id: {"latency_ms": 24, "jitter_ms": 2, "loss_pct": 0.1, "availability_pct": 100},
               lte.id: {"latency_ms": 60, "jitter_ms": 20, "loss_pct": 2, "availability_pct": 99}}
    states = {a.id: "UP", b.id: "UP", lte.id: "UP"}
    e = explain_steering(d, "10.10.1.55", "52.113.1.1", "UDP", 3478, metrics, states)
    assert e["selected_link"] == "ISP-B" and "jitter menor" in e["reason"] and e["policy"] == "realtime"
    e2 = explain_steering(d, "10.10.1.55", "8.8.8.8", "TCP", 443, metrics, states, profile_name="BULK_TRANSFER")
    assert e2["selected_link"] in ("ISP-A", "ISP-B")   # cheapest healthy (cost 1), not LTE
    states[b.id] = "DOWN"
    assert explain_steering(d, "10.10.1.55", "52.113.1.1", "UDP", 3478, metrics, states)["selected_link"] == "ISP-A"


def test_unmeasured_never_fakes_numbers():
    d = _doc()
    r = rank(d, "WEB", {}, {})
    assert r["measured"] is False and all(i["score"] is None and i["latency_ms"] is None for i in r["items"])


def test_effective_weights_capacity_and_maintenance():
    d = _doc()
    a, b, lte = d.wan_links
    w = effective_weights(d.wan_links, {a.id: 100, b.id: 100, lte.id: 50})
    assert w[a.id] == pytest.approx(10 / 15.5, rel=1e-3) and w[lte.id] > 0
    lte.maintenance = True
    assert effective_weights(d.wan_links, {})[lte.id] == 0


def test_network_validation():
    d = _doc()
    d.vlans = [Vlan(name="fin", parent="enp5s0", vlan_id=110, ipv4="10.110.0.1/24", mtu=1500),
               Vlan(name="fin2", parent="enp5s0", vlan_id=110, ipv4="10.110.0.1/25", mtu=9000)]
    d.lan_networks = [LanNetwork(name="lan", interface="enp4s0", ipv4_cidr="172.16.0.1/23", dhcp_mode="SERVER")]
    r = validate_network(d, {"dhcp_server_running": True, "interfaces": ["enp4s0"], "management_interfaces": ["enp3s0"]})
    codes = {f.code for f in r.findings}
    assert {"DUPLICATE_VLAN", "DUPLICATE_IP", "DHCP_CONFLICT", "PARENT_NOT_FOUND", "MANAGEMENT_PATH_AFFECTED"} <= codes
    assert "GATEWAY_UNREACHABLE" not in codes          # gateway transit != public routed block (§208)


def test_plan_avoids_tailscale_and_is_not_applied():
    p = generate_plan(_doc())
    assert p["applied"] is False
    txt = "\n".join(p["iproute2"])
    assert "table 52 " not in txt and "lookup 1001" in txt and "from 200.20.20.0/28 lookup 1001" in txt
    assert "nexthop via 200.10.10.1 dev enp1s0 weight 10" in txt
