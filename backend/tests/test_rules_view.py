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


def test_route_family_from_address(tmp_path, monkeypatch):
    """P0-12/14: rota IPv6 listada junto das IPv4 (ex.: default via fe80:: proto ra) deve ser família 6."""
    import json as _j
    import pyotp
    from fastapi.testclient import TestClient
    from fwcontrol import timeutil
    obs = tmp_path / "observed"
    obs.mkdir()
    w = lambda n, d: (obs / f"{n}.json").write_text(_j.dumps({"collected_at": timeutil.iso(), "data": d}))
    w("routes4", [{"dst": "default", "gateway": "192.0.2.1", "dev": "enp3s0"}, {"dst": "default", "gateway": "fe80::1", "dev": "enp3s0", "protocol": "ra"}])
    w("routes6", [{"dst": "default", "gateway": "fe80::1", "dev": "enp3s0", "protocol": "ra"}])
    w("rules4", [])
    w("rules6", [])
    from fwcontrol.settings import Settings
    from fwcontrol.api.app import create_app
    monkeypatch.setenv("FWC_STATE_DIR", str(tmp_path / "state"))
    app = create_app(Settings(state_dir=str(tmp_path / "state"), observed_dir=str(obs)))
    pw = app.state.fwc.identity.bootstrap_admin()
    c = TestClient(app, base_url="https://testserver")
    h = lambda: {"X-CSRF-Token": c.cookies.get("fwc_csrf")}
    c.post("/api/v1/auth/login", json={"username": "admin", "password": pw})
    c.post("/api/v1/auth/password", json={"current_password": pw, "new_password": "Correct-Horse-Battery-77"}, headers=h())
    sec = c.post("/api/v1/auth/mfa/enroll", headers=h()).json()["secret"]
    c.post("/api/v1/auth/mfa/confirm", json={"code": pyotp.TOTP(sec).now()}, headers=h())
    items = c.get("/api/v1/observed/routes").json()["items"]
    assert [(i["family"], i["gateway"]) for i in items] == [(4, "192.0.2.1"), (6, "fe80::1")]   # v6 classificada e deduplicada


def test_per_rule_origin_from_chain_prefix():
    from fwcontrol.rules_view import chain_manager
    assert chain_manager("ufw-user-input", "iptables-nft (unknown writer)") == "ufw (chain ufw-user-input)"
    assert chain_manager("ts-input", "x").startswith("tailscaled") and chain_manager("f2b-sshd", "x").startswith("fail2ban")
    assert chain_manager("input", "inframais-rede.service") == "inframais-rede.service"
    v = _view()
    ts = [r for r in v["rules"] if r["chain"].startswith("ts-")]
    assert ts and all(r["manager"].startswith("tailscaled") and "ts-" in r["origin_evidence"] for r in ts)
