"""REQ P0-10 / P0-11: DATA_PLANE_HEALTH separado de MANAGEABILITY (itens 17-21).

MULTIPLE_MANAGERS / drift degradam apenas MANAGEABILITY (ATTENTION), nunca o plano de dados nem o overall.
"""
import json
import os

from fwcontrol import timeutil
from fwcontrol.api import routes_data

FIX = os.path.join(os.path.dirname(__file__), "fixtures")


class _Obs:
    def __init__(self, files):
        self.files = files

    def data(self, name, default=None):
        return self.files.get(name, default)

    def collected_at(self, name):
        return timeutil.iso() if name in self.files else None

    def ruleset(self):
        from fwcontrol.importer import parse
        return parse(self.files["nft"]) if "nft" in self.files else None


def _state(tmp_path, **over):
    from fwcontrol.settings import Settings
    from fwcontrol.api.state import State
    st = State(Settings(state_dir=str(tmp_path / "state"), observed_dir=str(tmp_path / "obs")))
    files = {
        "nft": json.load(open(os.path.join(FIX, "prod_nft.json"))),
        "routes4": [{"dst": "default", "gateway": "192.0.2.1", "dev": "enp3s0"}],
        "sysctl": {"net.ipv4.ip_forward": "1", "net.netfilter.nf_conntrack_max": "65536"},
        "conntrack_stats": {"count": 443},
        "links": [{"ifname": "enp3s0", "flags": ["BROADCAST", "MULTICAST", "UP", "LOWER_UP"]},
                  {"ifname": "lo", "flags": ["LOOPBACK", "UP", "LOWER_UP"]}],
        "drift": {"state": "IN_SYNC"},
        "collector_health": {"state": "PROGRESSING"},
    }
    files.update(over)
    st.observed = _Obs(files)
    routes_data._CACHE.clear()
    return st


def test_ownership_conflict_is_manageability_not_dataplane(tmp_path):
    h = routes_data._health(_state(tmp_path))
    assert h["dimensions"]["data_plane"] == "OPERATIONAL"
    assert h["dimensions"]["manageability"] == "ATTENTION"          # prod_nft = MULTIPLE_MANAGERS
    assert h["overall"] != "CRITICAL"
    names = [c["name"] for c in h["subsystems"]["data_plane"]["checks"]]
    assert not any("drift" in n or "gerenciador" in n for n in names)


def test_drift_only_affects_manageability(tmp_path):
    h = routes_data._health(_state(tmp_path, drift={"state": "DRIFT_DETECTED"}))
    assert h["dimensions"]["data_plane"] == "OPERATIONAL"
    assert h["dimensions"]["manageability"] == "ATTENTION"


def test_missing_default_route_is_dataplane_critical(tmp_path):
    h = routes_data._health(_state(tmp_path, routes4=[{"dst": "10.0.0.0/8", "dev": "enp4s0"}]))
    assert h["dimensions"]["data_plane"] == "CRITICAL" and h["overall"] == "CRITICAL"


def test_link_without_carrier_is_attention_not_failure(tmp_path):
    links = [{"ifname": "enp3s0", "flags": ["UP", "LOWER_UP"]}, {"ifname": "enp1s0", "flags": ["NO-CARRIER", "UP"]}]
    h = routes_data._health(_state(tmp_path, links=links))
    assert h["dimensions"]["data_plane"] == "ATTENTION"
    chk = [c for c in h["subsystems"]["data_plane"]["checks"] if "carrier" in c["name"]][0]
    assert "enp1s0" in chk["detail"]


def test_unobserved_is_unknown_never_operational(tmp_path):
    st = _state(tmp_path)
    st.observed = _Obs({})
    h = routes_data._health(st)
    assert h["dimensions"]["data_plane"] == "UNKNOWN"
    assert h["dimensions"]["manageability"] == "UNKNOWN"
