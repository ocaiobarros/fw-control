import os
import pytest
from fwcontrol.importer import parse
from fwcontrol.prodpath import explain
from fwcontrol.roundtrip import roundtrip

ROOT = os.geteuid() == 0


def test_ownership_conflict_detected(prod):
    rs, _, _ = prod
    s = rs.summary()
    assert s["conflict"] == "FIREWALL_OWNERSHIP_CONFLICT"
    assert s["opaque"] == 8 and s["rules"] == 71
    owners = {t.name: t.owner for t in rs.tables}
    assert owners["mooo_emerg"] == "CUSTOM_SCRIPT" and owners["filter"] == "IPTABLES_NFT"


def test_opaque_never_rendered_as_equivalent(prod):
    rs, _, _ = prod
    xt = [r for t in rs.tables for c in t.chains.values() for r in c.rules if any(u.startswith("xt") for u in r.unsupported)]
    assert xt and all(r.status == "OPAQUE_UNMANAGED" and r.confidence == 0 for r in xt)


@pytest.mark.priv
@pytest.mark.skipif(not ROOT, reason="needs root for unshare -n")
def test_roundtrip_custom_tables_equivalent(prod):
    rs, _, raw = prod
    import json
    res = {r["table"]: r["status"] for r in roundtrip(rs, json.loads(raw) if isinstance(raw, str) else raw)}
    for t in ("ip mooo_emerg", "ip mooo_wifi", "ip mooo_input", "ip6 mooo_input6"):
        assert res[t] == "EQUIVALENT"
    assert res["ip filter"] == "NOT_REPRESENTABLE"


@pytest.mark.parametrize("src,dst,proto,dport,iif,final", [
    ("172.16.0.50", "8.8.8.8", "TCP", 443, "enp4s0", "ACCEPT (encaminhado)"),
    ("172.16.30.20", "172.16.0.50", "TCP", 445, "enp4s0.30", "DROP"),
    ("172.16.0.50", "1.1.1.1", "TCP", 853, "enp4s0", "DROP"),
    ("172.16.0.50", "9.9.9.9", "UDP", 53, "enp4s0", "ACCEPT (entregue ao firewall)"),
    ("203.0.113.9", "192.168.0.36", "TCP", 22, "enp3s0", "DROP"),
    ("192.168.50.10", "172.16.0.50", "TCP", 3389, "tun0", "ACCEPT (encaminhado)"),
])
def test_production_path(prod, src, dst, proto, dport, iif, final):
    rs, net, _ = prod
    assert explain(rs, net, src, dst, proto, dport=dport, in_iface=iif)["final"] == final
