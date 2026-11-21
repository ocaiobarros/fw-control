import json, os, sys
import pytest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
FIX = os.path.join(os.path.dirname(__file__), "fixtures")


def load(name):
    with open(os.path.join(FIX, name)) as f:
        return json.load(f)


@pytest.fixture
def doc():
    from fwcontrol.samples import lab_document
    return lab_document()


@pytest.fixture
def prod():
    if not os.path.exists(os.path.join(FIX, "prod_nft.json")):
        pytest.skip("production snapshot fixtures not present (never committed); run tools/fw-snapshot + tools/make-fixtures")
    from fwcontrol.importer import parse
    from fwcontrol.prodpath import ObservedNet
    raw = load("prod_nft.json")
    net = ObservedNet([r for r in load("prod_ip_route_all.json") if ":" not in r.get("dst", "")],
                      load("prod_ip6_route_all.json"), load("prod_ip_rule.json"), load("prod_ip6_rule.json"),
                      load("prod_ip_address.json"))
    return parse(raw), net, raw


def pytest_configure(config):
    config.addinivalue_line("markers", "lab: requires root + network namespaces (isolated LAB)")
    config.addinivalue_line("markers", "priv: requires root for unshare --net")
