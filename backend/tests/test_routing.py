"""Rotas e dois links: só itens proto 250; nunca a rota do DHCP; failover só com o documento confirmado."""
import json
import subprocess

import pytest

from fwcontrol import routing
from fwcontrol.apply_helper import Helper, dispatch

IFS = {"lo", "enp1s0", "enp3s0", "enp4s0", "tailscale0"}
CONN = {"enp3s0": ["192.168.0.0/24"], "enp1s0": ["10.255.255.0/30"], "enp4s0": ["172.16.0.0/23"]}
L1 = {"id": "wan1", "name": "Internet (roteador)", "iface": "enp3s0", "gw": "192.168.0.1", "src": "192.168.0.36", "table": 201, "role": "primary"}
L2 = {"id": "wan2", "name": "MikroTik", "iface": "enp1s0", "gw": "10.255.255.1", "src": "10.255.255.2", "table": 202, "role": "backup"}
DOC = {"links": [L1, L2], "failover": {"enabled": False}, "static_routes": []}


def test_desired_symmetric_rules_keep_local_routes_first():
    w = routing.desired(routing.normalize(DOC, IFS, CONN))
    assert {"dst": "default", "gw": "10.255.255.1", "dev": "enp1s0", "table": "202", "metric": None} in w["routes"]
    assert w["rules"][:2] == [{"priority": 5300, "src": "192.168.0.36", "table": "main", "suppress_prefixlength": 0},
                              {"priority": 5301, "src": "192.168.0.36", "table": "201"}]
    assert not any(r["table"] == "main" and r["dst"] == "default" for r in w["routes"])   # navegação não muda


def test_failover_route_only_when_on_backup_and_enabled():
    d = routing.normalize({**DOC, "failover": {"enabled": True}}, IFS, CONN)
    assert not any(r["table"] == "main" and r["dst"] == "default" for r in routing.desired(d, False)["routes"])
    fo = [r for r in routing.desired(d, True)["routes"] if r["table"] == "main" and r["dst"] == "default"]
    assert fo == [{"dst": "default", "gw": "10.255.255.1", "dev": "enp1s0", "table": "main", "metric": 10}]
    assert not any(r["table"] == "main" for r in routing.desired(routing.normalize(DOC, IFS, CONN), True)["routes"])


@pytest.mark.parametrize("doc,msg", [
    ({**DOC, "static_routes": [{"id": "r1", "dst": "0.0.0.0/0", "dev": "enp1s0"}]}, "rota padrão"),
    ({**DOC, "static_routes": [{"id": "r1", "dst": "100.100.0.0/16", "dev": "enp1s0"}]}, "protegida"),
    ({**DOC, "links": [{**L2, "gw": "10.9.9.9"}]}, "não está em nenhuma rede"),
    ({**DOC, "links": [L1, {**L2, "table": 201}]}, "única"),
    ({**DOC, "links": [L1, {**L2, "role": "primary"}]}, "no máximo um link principal"),
    ({"links": [L1], "failover": {"enabled": True}}, "exige um link principal e um reserva"),
])
def test_validation(doc, msg):
    with pytest.raises(routing.Invalid, match=msg):
        routing.normalize(doc, IFS, CONN)


def test_commands_add_before_remove_and_only_proto250():
    want = routing.desired(routing.normalize({**DOC, "links": [L2]}, IFS, CONN))
    have = routing.current([{"dst": "default", "gateway": "192.168.0.1", "dev": "enp3s0", "protocol": "dhcp", "metric": 100},
                            {"dst": "10.1.0.0/16", "gateway": "10.255.255.1", "dev": "enp1s0", "protocol": "250", "metric": 50}],
                           [{"priority": 5270, "src": "all", "table": "52", "protocol": "unspec"}])
    assert [r["dst"] for r in have["routes"]] == ["10.1.0.0/16"]           # a do DHCP é invisível para o painel
    cmds = routing.commands(want, have)
    verbs = [c[3] for c in cmds]
    assert verbs == sorted(verbs, key=lambda v: v != "add")                  # adiciona antes de remover
    assert cmds[-1][:5] == ["ip", "-4", "route", "del", "10.1.0.0/16"]
    assert all("250" in c for c in cmds)
    assert not any("52" == x for c in cmds for x in c)                       # Tailscale intocado


class FakeIp:
    def __init__(self):
        self.routes = [{"dst": "default", "gateway": "192.168.0.1", "dev": "enp3s0", "protocol": "dhcp", "metric": 100}]
        self.rules = [{"priority": 5270, "src": "all", "table": "52", "protocol": "unspec"}]
        self.calls = []

    def __call__(self, argv, stdin=None):
        self.calls.append(argv)
        ok = lambda out="": subprocess.CompletedProcess(argv, 0, out, "")
        if argv[:3] == ["ip", "-j", "-4"]:
            if argv[3] == "route":
                if "proto" in argv:     # comportamento real do iproute2: com filtro de proto, o campo some
                    return ok(json.dumps([{k: v for k, v in r.items() if k != "protocol"} for r in self.routes if r["protocol"] == argv[argv.index("proto") + 1]]))
                return ok(json.dumps(self.routes + [{"dst": "127.0.0.1", "dev": "lo", "table": "local", "protocol": "kernel"}]))
            if argv[3] == "rule":
                return ok(json.dumps(self.rules))
            loc = {"enp3s0": ("192.168.0.36", 24), "enp1s0": ("10.255.255.2", 30), "enp4s0": ("172.16.0.1", 23)}
            return ok(json.dumps([{"ifname": k, "addr_info": [{"family": "inet", "local": a, "prefixlen": n}]} for k, (a, n) in loc.items()]))
        if argv[:3] == ["ip", "-4", "route"]:
            a = dict(zip(argv[5::2], argv[6::2]))
            r = {"dst": argv[4], "gateway": a.get("via"), "dev": a["dev"], "protocol": "250", "metric": int(a["metric"]) if "metric" in a else None,
                 **({"table": a["table"]} if a["table"] != "main" else {})}
            if argv[3] == "add":
                self.routes.append(r)
            else:
                self.routes = [x for x in self.routes if not (x["protocol"] == "250" and x["dst"] == r["dst"] and x.get("table", "main") == a["table"] and x.get("metric") == r["metric"])]
            return ok()
        if argv[:3] == ["ip", "-4", "rule"]:
            a = dict(zip(argv[4::2], argv[5::2]))
            r = {"priority": int(a["priority"]), "src": a["from"], "table": a["lookup"], "protocol": "250"}
            if "suppress_prefixlength" in a:
                r["suppress_prefixlen"] = int(a["suppress_prefixlength"])
            if argv[3] == "add":
                self.rules.append(r)
            else:
                self.rules = [x for x in self.rules if x != r]
            return ok()
        if argv[0] in ("systemd-run", "systemctl"):
            return ok()
        if argv[:2] == ["/usr/sbin/nft", "-j"]:
            return ok(json.dumps({"nftables": []}))
        return ok()


def H(tmp_path, ip, clock=None):
    clock = clock or [1000.0]
    return Helper(runner=ip, state=str(tmp_path), ifaces=lambda: IFS, kmod=lambda t: (True, []), now=lambda: clock[0])


def test_routes_apply_rollback_never_touch_dhcp(tmp_path):
    ip = FakeIp()
    h = H(tmp_path, ip)
    r = dispatch(h, {"op": "apply", "domain": "routes", "doc": DOC, "author": "admin", "reason": "dois links"})
    assert r["ok"], r
    assert len([x for x in ip.rules if x["protocol"] == "250"]) == 4 and len([x for x in ip.routes if x["protocol"] == "250"]) == 2
    st = dispatch(h, {"op": "status"})
    assert st["pending"]["domain"] == "routes"
    assert dispatch(h, {"op": "rollback", "tx": r["tx"], "author": "watchdog"})["restored"]
    assert ip.routes == [{"dst": "default", "gateway": "192.168.0.1", "dev": "enp3s0", "protocol": "dhcp", "metric": 100}]
    assert ip.rules == [{"priority": 5270, "src": "all", "table": "52", "protocol": "unspec"}]


def test_failover_requires_confirmed_doc_and_toggles_preferred_default(tmp_path):
    ip = FakeIp()
    h = H(tmp_path, ip)
    assert "não está ligado" in dispatch(h, {"op": "failover", "state": "backup", "author": "linkmon"})["error"]
    r = dispatch(h, {"op": "apply", "domain": "routes", "doc": {**DOC, "failover": {"enabled": True}}, "author": "admin"})
    assert not dispatch(h, {"op": "failover", "state": "backup", "author": "linkmon"})["ok"]   # ainda não confirmado
    dispatch(h, {"op": "confirm", "tx": r["tx"], "author": "admin"})
    assert dispatch(h, {"op": "failover", "state": "backup", "author": "linkmon"})["on_backup"]
    mains = [x for x in ip.routes if x["dst"] == "default" and "table" not in x]
    assert {(x["dev"], x["metric"]) for x in mains} == {("enp3s0", 100), ("enp1s0", 10)}     # DHCP continua lá
    assert dispatch(h, {"op": "failover", "state": "primary", "author": "linkmon"})["on_backup"] is False
    assert [x["dev"] for x in ip.routes if x["dst"] == "default" and "table" not in x] == ["enp3s0"]
    assert dispatch(h, {"op": "routes_status"})["problems"] == []


def test_guard_restores_routes_removed_by_networkd(tmp_path):
    ip = FakeIp()
    h = H(tmp_path, ip)
    r = dispatch(h, {"op": "apply", "domain": "routes", "doc": DOC, "author": "admin"})
    dispatch(h, {"op": "confirm", "tx": r["tx"], "author": "admin"})
    assert h.guard()["noop"] == "estado confere"
    ip.routes = [x for x in ip.routes if x["protocol"] != "250"]            # networkd limpou rotas "estrangeiras"
    h.guard()
    assert len([x for x in ip.routes if x["protocol"] == "250"]) == 2
