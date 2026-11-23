"""API: /observed/writers (escritores por processo) e /observed/qos (class/filter por interface)."""
import json

import pyotp
import pytest
from fastapi.testclient import TestClient

from fwcontrol import timeutil
from test_audit_writers import LOG
from fwcontrol.audit_writers import parse_audit

STRONG = "Xk9#mQ2!vLp7$wRz"


def _write(obs, name, data):
    (obs / f"{name}.json").write_text(json.dumps({"collected_at": timeutil.iso(), "data": data}))


def _client(tmp_path, monkeypatch, seed):
    obs = tmp_path / "observed"
    obs.mkdir()
    seed(obs)
    monkeypatch.setenv("FWC_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.setenv("FWC_OBSERVED_DIR", str(obs))
    from fwcontrol.settings import Settings
    from fwcontrol.api.app import create_app
    app = create_app(Settings(state_dir=str(tmp_path / "state"), observed_dir=str(obs)))
    pw = app.state.fwc.identity.bootstrap_admin()
    c = TestClient(app, base_url="https://testserver")
    h = lambda: {"X-CSRF-Token": c.cookies.get("fwc_csrf")}
    c.post("/api/v1/auth/login", json={"username": "admin", "password": pw})
    c.post("/api/v1/auth/password", json={"current_password": pw, "new_password": STRONG}, headers=h())
    secret = c.post("/api/v1/auth/mfa/enroll", headers=h()).json()["secret"]
    assert c.post("/api/v1/auth/mfa/confirm", json={"code": pyotp.TOTP(secret).now()}, headers=h()).status_code == 200
    return c


QDISC = [{"dev": "enp1s0", "kind": "fq_codel", "handle": "0:", "root": True, "options": {}}, {"dev": "tun1", "kind": "fq_codel", "handle": "0:", "root": True, "options": {}}]


def test_qos_without_perif_is_not_observed(tmp_path, monkeypatch):
    c = _client(tmp_path, monkeypatch, lambda o: _write(o, "tc", QDISC))
    q = c.get("/api/v1/observed/qos").json()
    assert q["classes"] == "NOT_OBSERVED" and q["filters"] == "NOT_OBSERVED"


def test_qos_perif_observed_empty_and_unknown_on_failure(tmp_path, monkeypatch):
    def seed(o):
        _write(o, "tc", QDISC)
        _write(o, "tc_perif", {"enp1s0": {"classes": [], "filters": [], "ingress_filters": []},
                               "tun1": {"classes": None, "filters": [], "ingress_filters": [], "errors": ["classes: rc=2"]}})
    q = _client(tmp_path, monkeypatch, seed).get("/api/v1/observed/qos").json()
    rows = {i["interface"]: i for i in q["interfaces"]}
    assert rows["enp1s0"]["classes"] == [] and rows["tun1"]["classes"] is None   # falha ≠ zero
    assert q["classes"] == "PARTIAL" and q["class_count"] == 0


def test_writers_endpoint(tmp_path, monkeypatch):
    c = _client(tmp_path, monkeypatch, lambda o: _write(o, "nf_writers", {"events": parse_audit(LOG), "holders": [], "audit_log_readable": True}))
    w = c.get("/api/v1/observed/writers").json()
    assert w["source"] == "OBSERVED" and w["events"] == 3
    t = {x["table"]: x for x in w["tables"]}
    assert t["filter"]["writers"][0]["launched_by"] == "service"


def test_writers_not_observed(tmp_path, monkeypatch):
    w = _client(tmp_path, monkeypatch, lambda o: None).get("/api/v1/observed/writers").json()
    assert w["source"] == "NOT_OBSERVED" and w["tables"] == []
