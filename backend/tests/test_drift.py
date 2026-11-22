"""REQ P0-05..P0-09 (itens 10-16): drift com atribuição, diff, deduplicação e resolução."""
from fwcontrol.drift import DriftTracker, parse_objects, routes_text

TS_TABLE = "table ip filter {{\n\tchain ts-input {{\n{rules}\n\t}}\n\tchain INPUT {{\n\t\tjump ts-input\n\t}}\n}}\n"
MOOO = "table ip mooo_input {{\n\tchain input {{\n{rules}\n\t}}\n}}\n"
UNK = "table ip weird {{\n\tchain c {{\n{rules}\n\t}}\n}}\n"
SVC = {"tailscaled.service": "active"}


def rs(ts=("accept",), mooo=("tcp dport 22 accept", "drop"), unk=None):
    t = TS_TABLE.format(rules="\n".join("\t\t" + r for r in ts)) + MOOO.format(rules="\n".join("\t\t" + r for r in mooo))
    if unk:
        t += UNK.format(rules="\n".join("\t\t" + r for r in unk))
    return t


def test_parse_objects():
    o = parse_objects(rs())
    assert o["ip mooo_input/input"] == ["tcp dport 22 accept", "drop"] and "ip filter/ts-input" in o


def test_known_manager_rewrite_is_expected():
    t = DriftTracker()
    t.observe(rs(), "t0", SVC)
    ev = t.observe(rs(ts=("accept", "iifname tailscale0 accept")), "t1", SVC)
    kinds = [e["kind"] for e in ev]
    assert "config.change.expected" in kinds
    g = next(g for g in t.groups.values() if g["kind"] == "change")
    assert g["classification"] == "EXPECTED_CHANGE" and g["managers"] == ["tailscaled (iptables-nft)"]
    assert g["diff"]["added_rules"][0] == {"object": "ip filter/ts-input", "rule": "iifname tailscale0 accept"}


def test_static_manager_change_is_unexpected_with_before_after():
    t = DriftTracker()
    t.observe(rs(), "t0", SVC)
    ev = t.observe(rs(mooo=("tcp dport 2222 accept", "drop")), "t1", SVC)
    d = [e for e in ev if e["kind"] == "config.drift"]
    assert d and d[0]["data"]["classification"] == "UNEXPECTED_CHANGE"
    g = next(g for g in t.groups.values() if g["kind"] == "change")
    assert {"object": "ip mooo_input/input", "rule": "tcp dport 22 accept"} in g["diff"]["removed_rules"]
    assert {"object": "ip mooo_input/input", "rule": "tcp dport 2222 accept"} in g["diff"]["added_rules"]


def test_unknown_owner():
    t = DriftTracker()
    t.observe(rs(unk=("accept",)), "t0", SVC)
    t.observe(rs(unk=("drop",)), "t1", SVC)
    g = next(g for g in t.groups.values() if g["kind"] == "change")
    assert g["classification"] == "UNKNOWN_ORIGIN"


def test_same_drift_repeated_is_deduplicated():
    t = DriftTracker()
    t.observe(rs(), "t0", SVC)
    published = []
    for i in range(5):   # flapping A→B→A→B: mesma mudança repetida
        published += t.observe(rs(mooo=("tcp dport 2222 accept", "drop")), f"t{2*i+1}", SVC)
        published += t.observe(rs(), f"t{2*i+2}", SVC)
    change_groups = [g for g in t.groups.values() if g["kind"] == "change"]
    assert len(change_groups) == 2 and all(g["occurrences"] == 5 for g in change_groups)
    assert sum(1 for e in published if e["kind"] == "config.drift" and e["data"].get("vs") != "baseline") == 2   # não 10


def test_drift_resolved_when_back_to_baseline():
    t = DriftTracker()
    t.observe(rs(), "t0", SVC)
    t.observe(rs(mooo=("drop",)), "t1", SVC)
    ev = t.observe(rs(), "t2", SVC)
    base = [g for g in t.groups.values() if g["kind"] == "baseline"]
    assert base and base[0]["status"] == "RESOLVED" and any(e["kind"] == "config.drift.resolved" for e in ev)


def test_multiple_different_drifts_are_separate_groups():
    t = DriftTracker()
    t.observe(rs(), "t0", SVC)
    t.observe(rs(mooo=("tcp dport 2222 accept", "drop")), "t1", SVC)
    t.observe(rs(mooo=("tcp dport 2222 accept", "udp dport 53 accept", "drop")), "t2", SVC)
    assert len([g for g in t.groups.values() if g["kind"] == "change"]) == 2


def test_rule_reorder_detected():
    t = DriftTracker()
    t.observe(rs(), "t0", SVC)
    t.observe(rs(mooo=("drop", "tcp dport 22 accept")), "t1", SVC)
    g = next(g for g in t.groups.values() if g["kind"] == "change")
    assert g["diff"]["reordered_objects"] == ["ip mooo_input/input"] and not g["diff"]["added_rules"]


def test_route_change_attribution():
    t = DriftTracker(scope="routing")
    r0 = [{"dst": "default", "gateway": "192.0.2.1", "dev": "enp3s0", "protocol": "dhcp", "metric": 100, "table": "main"},
          {"dst": "100.64.0.5", "dev": "tailscale0", "table": "52"}]
    t.observe(routes_text(r0), "t0", SVC)
    t.observe(routes_text(r0 + [{"dst": "100.64.0.9", "dev": "tailscale0", "table": "52"}]), "t1", SVC)
    g = next(g for g in t.groups.values() if g["kind"] == "change")
    assert g["classification"] == "EXPECTED_CHANGE" and g["scope"] == "routing"
    t.observe(routes_text([{**r0[0], "gateway": "192.0.2.254"}, r0[1], {"dst": "100.64.0.9", "dev": "tailscale0", "table": "52"}]), "t2", SVC)
    g2 = [g for g in t.groups.values() if g["kind"] == "change" and g["classification"] == "UNEXPECTED_CHANGE"]
    assert g2 and g2[0]["tables"] == ["route main"]
