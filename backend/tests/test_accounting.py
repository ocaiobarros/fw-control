"""REQ P0-01..P0-04 / E-01 / E-02: verdade da contabilização do conntrack.

acct OFF  -> sessões disponíveis, bytes indisponíveis (None/N/A), ranking por sessões, aviso explícito. Nunca bytes=0.
acct ON   -> bytes somados, ranking por bytes quando pedido.
"""
import json

import pyotp
import pytest
from fastapi.testclient import TestClient

from fwcontrol import timeutil
from fwcontrol.accounting import BYTES_UNAVAILABLE_MSG, accounting_state, aggregate
from fwcontrol.collector import parse_conntrack, parse_sysctl

# Endereços de documentação (RFC 5737) — nenhum dado de produção.
CT_OFF = """\
ipv4     2 tcp      6 431999 ESTABLISHED src=192.0.2.10 dst=198.51.100.1 sport=50000 dport=443 src=198.51.100.1 dst=203.0.113.1 sport=443 dport=50000 [ASSURED] mark=0 use=1
ipv4     2 tcp      6 431999 ESTABLISHED src=192.0.2.10 dst=198.51.100.2 sport=50001 dport=443 src=198.51.100.2 dst=203.0.113.1 sport=443 dport=50001 [ASSURED] mark=0 use=1
ipv4     2 udp      17 25 src=192.0.2.20 dst=198.51.100.1 sport=40000 dport=53 src=198.51.100.1 dst=203.0.113.1 sport=53 dport=40000 mark=0 use=1
"""
CT_ON = """\
ipv4     2 tcp      6 431999 ESTABLISHED src=192.0.2.10 dst=198.51.100.1 sport=50000 dport=443 packets=10 bytes=1000 src=198.51.100.1 dst=203.0.113.1 sport=443 dport=50000 packets=20 bytes=90000 [ASSURED] mark=0 use=1
ipv4     2 tcp      6 431999 ESTABLISHED src=192.0.2.10 dst=198.51.100.2 sport=50001 dport=443 packets=1 bytes=60 src=198.51.100.2 dst=203.0.113.1 sport=443 dport=50001 packets=1 bytes=40 [ASSURED] mark=0 use=1
ipv4     2 udp      17 25 src=192.0.2.20 dst=198.51.100.1 sport=40000 dport=53 packets=1 bytes=70 src=198.51.100.1 dst=203.0.113.1 sport=53 dport=40000 packets=1 bytes=200 mark=0 use=1
"""
KEY = "net.netfilter.nf_conntrack_acct"


# ----------------------------------------------------------------- parser
def test_parse_conntrack_off_has_no_counters():
    rows = parse_conntrack(CT_OFF)
    assert len(rows) == 3
    assert all(r["bytes"] is None and r["packets"] is None for r in rows)


def test_parse_conntrack_on_sums_both_directions():
    rows = parse_conntrack(CT_ON)
    assert rows[0]["bytes"] == 91000 and rows[0]["packets"] == 30


def test_parse_sysctl_is_keyed_not_positional():
    # uma chave ausente no meio não pode deslocar as demais
    out = parse_sysctl("net.netfilter.nf_conntrack_max = 65536\nsysctl: cannot stat /proc/sys/x\n"
                       "net.netfilter.nf_conntrack_acct = 0\n")
    assert out == {"net.netfilter.nf_conntrack_max": "65536", KEY: "0"}


# ----------------------------------------------------------------- state
def test_state_off_from_sysctl():
    a = accounting_state({KEY: "0"}, parse_conntrack(CT_OFF))
    assert a["state"] == "OFF" and a["bytes_available"] is False and a["sessions_available"] is True
    assert a["message"] == BYTES_UNAVAILABLE_MSG


def test_state_on_from_sysctl():
    a = accounting_state({KEY: "1"}, parse_conntrack(CT_ON))
    assert a["state"] == "ON" and a["bytes_available"] is True and a["message"] is None


def test_state_unknown_without_sysctl_and_counters():
    a = accounting_state({}, parse_conntrack(CT_OFF))
    assert a["state"] == "UNKNOWN" and a["bytes_available"] is False


def test_state_on_inferred_from_samples_when_sysctl_missing():
    a = accounting_state({}, parse_conntrack(CT_ON))
    assert a["state"] == "ON" and a["source"] == "conntrack-sample"


def test_state_on_but_flows_predate_acct_is_not_available():
    # acct ligado depois que os fluxos foram criados: sem contadores na amostra -> não inventar
    a = accounting_state({KEY: "1"}, parse_conntrack(CT_OFF))
    assert a["state"] == "ON" and a["bytes_available"] is False


# ----------------------------------------------------------------- aggregation
def test_aggregate_off_ranks_by_sessions_and_bytes_none():
    rows = aggregate(parse_conntrack(CT_OFF), lambda c: c["src"], bytes_available=False)
    assert rows[0] == {"key": "192.0.2.10", "sessions": 2, "bytes": None}
    assert all(r["bytes"] is None for r in rows)
    assert all(r["bytes"] != 0 for r in rows)


def test_aggregate_on_ranks_by_bytes():
    rows = aggregate(parse_conntrack(CT_ON), lambda c: c["dst"], bytes_available=True)
    assert rows[0]["key"] == "198.51.100.1" and rows[0]["bytes"] == 91000 + 270


# ----------------------------------------------------------------- API (installed code path, TestClient, sem porta)
STRONG = "Correct-Horse-Battery-77"


def _write(obs, name, data):
    (obs / f"{name}.json").write_text(json.dumps({"collected_at": timeutil.iso(), "data": data}))


@pytest.fixture(params=["0", "1"])
def api(request, tmp_path, monkeypatch):
    obs = tmp_path / "observed"
    obs.mkdir()
    ct = parse_conntrack(CT_ON if request.param == "1" else CT_OFF)
    _write(obs, "conntrack", ct)
    _write(obs, "sysctl", {KEY: request.param, "net.netfilter.nf_conntrack_max": "65536"})
    monkeypatch.setenv("FWC_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.setenv("FWC_OBSERVED_DIR", str(obs))
    from fwcontrol.settings import Settings
    from fwcontrol.api.app import create_app
    app = create_app(Settings(state_dir=str(tmp_path / "state"), observed_dir=str(obs)))
    st = app.state.fwc
    pw = st.identity.bootstrap_admin()
    c = TestClient(app, base_url="https://testserver")
    h = lambda: {"X-CSRF-Token": c.cookies.get("fwc_csrf")}
    c.post("/api/v1/auth/login", json={"username": "admin", "password": pw})
    c.post("/api/v1/auth/password", json={"current_password": pw, "new_password": STRONG}, headers=h())
    secret = c.post("/api/v1/auth/mfa/enroll", headers=h()).json()["secret"]
    r = c.post("/api/v1/auth/mfa/confirm", json={"code": pyotp.TOTP(secret).now()}, headers=h())
    assert r.status_code == 200, r.text
    return c, request.param


def test_api_accounting_and_top(api):
    c, acct = api
    a = c.get("/api/v1/observed/accounting").json()
    top = c.get("/api/v1/intel/top?by=src&metric=bytes").json()
    sess = c.get("/api/v1/observed/sessions").json()
    if acct == "0":
        assert a["state"] == "OFF" and a["bytes_available"] is False
        assert top["metric"] == "sessions" and top["metrics_available"] == ["sessions"]
        assert top["warning"] == BYTES_UNAVAILABLE_MSG
        assert top["items"][0] == {"key": "192.0.2.10", "sessions": 2, "bytes": None}
        assert all(i["bytes"] is None for i in top["items"])
        assert all(s["bytes"] is None for s in sess["items"])
        assert sess["accounting"]["bytes_available"] is False
    else:
        assert a["state"] == "ON" and a["bytes_available"] is True
        assert top["metric"] == "bytes" and "bytes" in top["metrics_available"]
        assert top["items"][0]["bytes"] == 91100
    assert c.get("/api/v1/intel/top?metric=pacotes").status_code == 422
