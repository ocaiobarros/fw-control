"""Monitor de links: nunca mede pelo caminho errado; failover só com histerese e reserva saudável."""
from fwcontrol.linkmon import Monitor

L1 = {"id": "wan1", "iface": "enp3s0", "gw": "192.168.0.1", "src": "192.168.0.36", "table": 201, "role": "primary", "name": "a"}
L2 = {"id": "wan2", "iface": "enp1s0", "gw": "10.255.255.1", "src": "10.255.255.2", "table": 202, "role": "backup", "name": "b"}


class World:
    def __init__(self, failover=True, routed=True):
        self.up = {"192.168.0.36": True, "10.255.255.2": True, "enp3s0": True, "enp1s0": True}
        self.on_backup, self.calls = False, []
        self.doc = {"links": [L1, L2], "failover": {"enabled": failover}}
        self.routed = routed

    def call(self, req):
        self.calls.append(req)
        if req["op"] == "routes_status":
            rules = [{"src": l["src"], "table": str(l["table"])} for l in self.doc["links"]] if self.routed else []
            return {"ok": True, "active": {"doc": self.doc}, "kernel": {"rules": rules}, "failover": {"on_backup": self.on_backup}}
        if req["op"] == "failover":
            self.on_backup = req["state"] == "backup"
            return {"ok": True, "on_backup": self.on_backup}

    def ping(self, src, target, timeout=1):
        return 12.0 if self.up.get(src) else None


def M(w, tmp_path):
    t = [0.0]
    m = Monitor(w.call, pinger=w.ping, now=lambda: (t.__setitem__(0, t[0] + 10), t[0])[1], obs_dir=str(tmp_path))
    return m


def test_not_configured_never_reports_up(tmp_path):
    w = World(routed=False)
    d = M(w, tmp_path).round()
    assert [l["state"] for l in d["links"]] == ["NOT_CONFIGURED", "NOT_CONFIGURED"]
    assert d["links"][1]["gateway_ok"] is True


def test_failover_hysteresis_and_return(tmp_path):
    w = World()
    m = M(w, tmp_path)
    m.round()
    w.up["192.168.0.36"] = False                       # internet do principal cai
    m.round(); m.round()
    assert not w.on_backup                             # 2 rodadas: ainda não
    m.round()
    assert w.on_backup                                 # 3 rodadas (~30 s): reserva
    w.up["192.168.0.36"] = True
    for _ in range(5):
        m.round()
    assert w.on_backup                                 # 5 rodadas boas: ainda espera
    m.round()
    assert not w.on_backup                             # 6 rodadas (~60 s): volta
    assert [e["kind"] for e in m.events] == ["FAILOVER_TO_BACKUP", "BACK_TO_PRIMARY"]


def test_no_failover_when_backup_also_down_or_disabled(tmp_path):
    w = World()
    w.up["192.168.0.36"] = w.up["10.255.255.2"] = False
    m = M(w, tmp_path)
    for _ in range(5):
        d = m.round()
    assert not w.on_backup and "nada a fazer" in d["failover"]["decision"]
    w2 = World(failover=False)
    w2.up["192.168.0.36"] = False
    m2 = M(w2, tmp_path)
    for _ in range(5):
        m2.round()
    assert not any(c["op"] == "failover" for c in w2.calls)
