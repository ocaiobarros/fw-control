import json, os, time

import pyotp
import pytest
from fastapi.testclient import TestClient

from fwcontrol import timeutil
from fwcontrol.drift import DriftTracker

A = "table inet t {\n chain c {\n  tcp dport 22 accept\n }\n}\n"
B = "table inet t {\n chain c {\n  tcp dport 22 accept\n  udp dport 1195 accept\n }\n}\n"


def test_tracker_accept_only_reviewed_hash():
    t = DriftTracker()
    t.observe(A, "t0", {})
    t.observe(B, "t1", {})
    assert t.state_summary(t.last_hash)["state"] == "DRIFT_DETECTED"
    assert t.accept("0" * 64, "admin", "x", "t2")["ok"] is False          # hash diferente do atual: recusa
    r = t.accept(t.last_hash, "admin", "CHG-003 aprovado", "t2")
    assert r["ok"] and r["groups_accepted"] >= 1
    assert t.state_summary(t.last_hash)["state"] == "IN_SYNC"
    assert all(g["status"] == "ACCEPTED" and g["accepted_by"] == "admin" for g in t.groups.values())
    t.observe(B, "t3", {})
    assert not any(g["status"] == "OPEN" for g in t.groups.values())          # nada reabre


STRONG = "Correct-Horse-Battery-77"


def test_api_request_then_collector_applies(tmp_path, monkeypatch):
    obs = tmp_path / "observed"; obs.mkdir()
    t = DriftTracker(); t.observe(A, "t0", {}); t.observe(B, "t1", {})
    (obs / "drift_state.json").write_text(json.dumps({"collected_at": timeutil.iso(), "data": t.to_state()}))
    monkeypatch.setenv("FWC_STATE_DIR", str(tmp_path / "state")); monkeypatch.setenv("FWC_OBSERVED_DIR", str(obs))
    from fwcontrol.settings import Settings
    from fwcontrol.api.app import create_app
    app = create_app(Settings(state_dir=str(tmp_path / "state"), observed_dir=str(obs)))
    pw = app.state.fwc.identity.bootstrap_admin()
    c = TestClient(app, base_url="https://testserver")
    h = lambda: {"X-CSRF-Token": c.cookies.get("fwc_csrf")}
    c.post("/api/v1/auth/login", json={"username": "admin", "password": pw})
    c.post("/api/v1/auth/password", json={"current_password": pw, "new_password": STRONG}, headers=h())
    secret = c.post("/api/v1/auth/mfa/enroll", headers=h()).json()["secret"]
    c.post("/api/v1/auth/mfa/confirm", json={"code": pyotp.TOTP(secret).now()}, headers=h())
    body = {"scope": "ruleset", "expected_hash": t.last_hash, "reason": "mudança aprovada CHG-003"}
    r = c.post("/api/v1/observed/drift/accept", json=body, headers=h())
    assert r.status_code == 403
    c.post("/api/v1/auth/reauth", json={"password": STRONG, "totp_code": pyotp.TOTP(secret).at(time.time() + 30)}, headers=h())
    assert c.post("/api/v1/observed/drift/accept", json={**body, "expected_hash": "a" * 64}, headers=h()).status_code == 409
    r = c.post("/api/v1/observed/drift/accept", json=body, headers=h())
    assert r.status_code == 200 and r.json()["accepted"] == "PENDING"
    assert c.get("/api/v1/observed/drift/accept/ruleset").json()["pending"] is True
    # o coletor aplica
    from fwcontrol.collector import Collector
    from fwcontrol.journal import Journal
    col = Collector(str(obs), Journal(str(tmp_path / "j")))
    col._apply_baseline_request(t, "ruleset")
    assert t.baseline_hash == t.last_hash
    s = c.get("/api/v1/observed/drift/accept/ruleset").json()
    assert s["pending"] is False and s["last_result"]["ok"] is True and s["last_result"]["by"] == "admin"
