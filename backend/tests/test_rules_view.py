"""REQ P1-03..P1-08 / UX-FW 4,13,30,32,103,107: visão de regras observadas."""
import json
import os

from fwcontrol.importer import parse
from fwcontrol.rules_view import build

FIX = os.path.join(os.path.dirname(__file__), "fixtures", "prod_nft.json")


def _view():
    return build(parse(json.load(open(FIX))))


def test_evaluation_order_preserved():
    v = _view()
    for ch in v["chains"]:
        orders = [r["order"] for r in v["rules"] if r["chain_rank"] == ch["rank"]]
        assert orders == list(range(1, len(orders) + 1))           # 1..N na ordem do kernel, sem reordenar
    ranks = [r["chain_rank"] for r in v["rules"]]
    assert ranks == sorted(ranks)                                    # chains em ordem de hook/prioridade


def test_stable_ids_unique_and_not_positional():
    v = _view()
    ids = [r["id"] for r in v["rules"]]
    assert len(ids) == len(set(ids))
    assert all(len(i) == 12 for i in ids)


def test_counters_never_invented():
    for r in _view()["rules"]:
        if not r["counter_present"]:
            assert r["packets"] is None and r["bytes"] is None


def test_opaque_rules_keep_raw_and_reason():
    opaque = [r for r in _view()["rules"] if r["status"] == "OPAQUE_UNMANAGED"]
    assert opaque, "fixture de produção tem regras xt/iptables-nft opacas"
    assert all(r["raw"] and r["unsupported"] for r in opaque)


def test_default_policies_netfilter_semantics():
    pol = {p["hook"]: p for p in _view()["policies"]}
    assert set(pol) == {"input", "forward", "output"}
    for p in pol.values():
        if p["chains"]:
            any_drop = any((c["policy"] or "accept") == "drop" for c in p["chains"])
            assert p["effective"] == ("DROP" if any_drop else "ACCEPT")
        else:
            assert p["effective"] == "ACCEPT" and p["implicit"] is True


def test_human_fields_and_interfaces():
    v = _view()
    assert all("," not in i for i in v["interfaces"])
    dnat = [r for r in v["rules"] if r["action"] in ("DNAT", "REDIRECT", "MASQUERADE", "SNAT")]
    assert dnat and all(r["kind"] == "nat" for r in dnat)
    assert any(r["dport"] for r in v["rules"])
