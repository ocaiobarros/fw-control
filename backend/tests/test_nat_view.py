"""NAT operacional: publicações, saída, hairpin e destino efetivo só quando observado (nunca inventado)."""
import json
import os

from fwcontrol import nat_view
from test_writers_qos_api import _client, _write

FIX = os.path.join(os.path.dirname(__file__), "fixtures")


def R(**kw):
    base = {"id": "x", "kind": "nat", "family": "ip", "table": "t", "chain": "c", "hook": "prerouting", "order": 1, "handle": 1,
            "action": "DNAT", "target": None, "proto": "tcp", "src": [], "sport": [], "dst": [], "dport": [], "iif": [], "oif": [],
            "other": [], "nat": None, "packets": None, "bytes": None, "counter_present": False, "comment": None,
            "status": "MANAGED_CANDIDATE", "unsupported": [], "owner": "CUSTOM_SCRIPT", "manager": "m"}
    base.update(kw)
    return base


def F(src, dst, dport, rsrc, rsport, rdst=None, proto="tcp", sport="5000"):
    return {"family": "ipv4", "protocol": proto, "src": src, "dst": dst, "sport": sport, "dport": dport,
            "reply": {"src": rsrc, "dst": rdst or src, "sport": rsport, "dport": sport}, "nat": None}


ADDR = [{"ifname": "lan0", "addr_info": [{"family": "inet", "local": "10.0.0.1", "prefixlen": 24, "scope": "global"}]},
        {"ifname": "wan0", "addr_info": [{"family": "inet", "local": "203.0.113.5", "prefixlen": 24, "scope": "global"}]}]


def test_native_dnat_target_comes_from_rule_and_hairpin_links():
    dnat = R(id="d1", dst=["10.0.0.1"], dport=["8080"], iif=["lan0"], nat={"type": "DNAT", "to_addr": "10.0.0.18", "to_port": "8080"})
    hp = R(id="m1", hook="postrouting", action="MASQUERADE", dst=["10.0.0.18"], dport=["8080"], oif=["lan0"],
           other=["ct_status in dnat"], nat={"type": "MASQUERADE"})
    v = nat_view.build([dnat, hp], [], ADDR)
    i, o = v["inbound"][0], v["outbound"][0]
    assert i["to"] == {"addr": "10.0.0.18", "port": "8080", "source": "RULE"}
    assert o["hairpin"] and o["hairpin_for"] == ["d1"] and i["hairpin_by"] == ["m1"]
    assert o["to"] == {"addr": "10.0.0.1", "port": None, "source": "INTERFACE"}


def test_opaque_dnat_target_only_from_translated_flows():
    op = R(id="o1", action="CONTINUE", status="OPAQUE_UNMANAGED", unsupported=["xt target DNAT (iptables-nft compat, opaque)"],
           dst=["198.51.100.7"], dport=["443"])
    flows = [F("10.0.0.50", "198.51.100.7", "443", "100.64.0.9", "443"),          # traduzida
             F("10.0.0.51", "198.51.100.7", "443", "198.51.100.7", "443")]        # casou, sem tradução (anterior à regra?)
    i = nat_view.build([op], flows, ADDR)["inbound"][0]
    assert i["kind"] == "DNAT" and i["opaque"]
    assert i["to"] == {"addr": "100.64.0.9", "port": "443", "source": "CONNTRACK"}
    assert i["observed_flows"] == 2 and i["translated_flows"] == 1


def test_opaque_without_flows_is_unknown_never_invented():
    op = R(action="CONTINUE", status="OPAQUE_UNMANAGED", unsupported=["xt target DNAT (iptables-nft compat, opaque)"],
           dst=["198.51.100.7"], dport=["110"])
    v = nat_view.build([op], [F("10.0.0.50", "198.51.100.7", "443", "100.64.0.9", "443")], ADDR)
    assert v["inbound"][0]["to"]["source"] == "UNKNOWN" and v["inbound"][0]["to"]["addr"] is None
    assert v["summary"]["unknown_target"] == 1
    # sem amostra do conntrack: N/A, não zero
    assert nat_view.build([op], None, ADDR)["inbound"][0]["observed_flows"] is None


def test_iif_restricts_flows_to_interface_subnets():
    red = R(action="REDIRECT", proto="tcp,udp", dport=["53"], iif=["lan0"], nat={"type": "REDIRECT", "to_port": "53"})
    flows = [F("10.0.0.50", "8.8.8.8", "53", "10.0.0.1", "53", proto="udp"),       # cliente LAN redirecionado
             F("203.0.113.5", "9.9.9.9", "53", "9.9.9.9", "53", proto="udp")]     # o próprio firewall saindo pela WAN
    i = nat_view.build([red], flows, ADDR)["inbound"][0]
    assert i["observed_flows"] == 1 and i["translated_flows"] == 1 and i["to"]["addr"] == "este firewall"


def test_masquerade_flows_and_sessions_summary():
    m = R(hook="postrouting", action="MASQUERADE", src=["10.0.0.0/24"], oif=["wan0"], nat={"type": "MASQUERADE"})
    flows = [F("10.0.0.50", "1.1.1.1", "443", "1.1.1.1", "443", rdst="203.0.113.5"),
             F("10.0.0.51", "1.1.1.1", "443", "1.1.1.1", "443")]
    v = nat_view.build([m, R(id="j", action="JUMP", target="ts", hook="postrouting")], flows, ADDR)
    o = v["outbound"][0]
    assert o["observed_flows"] == 1 and o["observed_translated"] == ["203.0.113.5"]
    assert v["structural"][0]["target"] == "ts"
    assert v["sessions"] == {"sampled": 2, "snat": 1, "dnat": 0, "both": 0, "none": 1}


def test_nat_view_api(tmp_path, monkeypatch):
    def seed(o):
        _write(o, "nft", json.load(open(os.path.join(FIX, "prod_nft.json"))))
        _write(o, "conntrack", [])
    c = _client(tmp_path, monkeypatch, seed)
    r = c.get("/api/v1/observed/nat/view")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["summary"]["total"] == len(d["inbound"]) + len(d["outbound"]) + len(d["structural"])
    assert all("usage" in x for x in d["inbound"] + d["outbound"])


def test_nat_view_not_observed(tmp_path, monkeypatch):
    c = _client(tmp_path, monkeypatch, lambda o: None)
    assert c.get("/api/v1/observed/nat/view").status_code == 503


def test_opaque_xt_target_keeps_known_action_in_rules_view():
    """Alvo xt (iptables-nft) opaco: a AÇÃO (DNAT) é conhecida — não pode virar CONTINUE na lista de regras."""
    from fwcontrol.importer import parse
    from fwcontrol.rules_view import build
    nft = {"nftables": [
        {"table": {"family": "ip", "name": "nat", "handle": 1}},
        {"chain": {"family": "ip", "table": "nat", "name": "PREROUTING", "handle": 1, "type": "nat", "hook": "prerouting", "prio": -100, "policy": "accept"}},
        {"rule": {"family": "ip", "table": "nat", "chain": "PREROUTING", "handle": 2, "expr": [
            {"match": {"op": "==", "left": {"payload": {"protocol": "tcp", "field": "dport"}}, "right": 443}},
            {"counter": {"packets": 3, "bytes": 180}}, {"xt": {"type": "target", "name": "DNAT"}}]}}]}
    rules = build(parse(nft))["rules"]
    assert rules[0]["action"] == "DNAT" and rules[0]["status"] == "OPAQUE_UNMANAGED" and rules[0]["nat"] is None
    v = nat_view.build(rules, [], [])
    assert v["inbound"][0]["kind"] == "DNAT" and v["inbound"][0]["to"]["source"] == "UNKNOWN"
