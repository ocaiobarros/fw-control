import json, time

import pyotp
from fastapi.testclient import TestClient

from fwcontrol import timeutil, versions
from fwcontrol.versions import VersionStore

A = "table inet t {\n\tchain c {\n\t\ttcp dport 22 accept\n\t}\n}\n"
B = "table inet t {\n\tchain c {\n\t\ttcp dport 22 accept\n\t\tudp dport 1195 accept\n\t}\n}\n"


def test_store_dedup_prune_and_protect(tmp_path, monkeypatch):
    vs = VersionStore(str(tmp_path), "ruleset")
    assert vs.save(A, "2026-11-23T10:00:00Z")["rules"] == 1
    assert vs.save(A, "2026-11-23T10:01:00Z") is None                     # mesmo hash: não duplica
    e = vs.save(B, "2026-11-23T10:02:00Z")
    assert e["rules"] == 2 and vs.load(e["hash"]) == B
    monkeypatch.setattr(versions, "MAX_VERSIONS", 2)
    base = vs.index()[0]["hash"]
    for i in range(3):
        vs.save(A + f"# {i}\n", f"2026-11-23T11:0{i}:00Z", protect=base)
    idx = vs.index()
    assert len(idx) == 2 and idx[0]["hash"] == base                       # baseline preservada na poda
    assert vs.load("0" * 64) is None


def test_api_versions_list_diff_text(tmp_path, monkeypatch):
    obs = tmp_path / "observed"; obs.mkdir()
    vs = VersionStore(str(obs), "ruleset")
    a = vs.save(A, timeutil.iso())["hash"]
    b = vs.save(B, timeutil.iso())["hash"]
    (obs / "drift_state.json").write_text(json.dumps({"collected_at": timeutil.iso(), "data": {"last_hash": b, "baseline_hash": a}}))
    monkeypatch.setenv("FWC_STATE_DIR", str(tmp_path / "state")); monkeypatch.setenv("FWC_OBSERVED_DIR", str(obs))
    from fwcontrol.settings import Settings
    from fwcontrol.api.app import create_app
    app = create_app(Settings(state_dir=str(tmp_path / "state"), observed_dir=str(obs)))
    pw = app.state.fwc.identity.bootstrap_admin()
    c = TestClient(app, base_url="https://testserver")
    h = lambda: {"X-CSRF-Token": c.cookies.get("fwc_csrf")}
    c.post("/api/v1/auth/login", json={"username": "admin", "password": pw})
    c.post("/api/v1/auth/password", json={"current_password": pw, "new_password": "Correct-Horse-Battery-77"}, headers=h())
    secret = c.post("/api/v1/auth/mfa/enroll", headers=h()).json()["secret"]
    c.post("/api/v1/auth/mfa/confirm", json={"code": pyotp.TOTP(secret).now()}, headers=h())
    items = c.get("/api/v1/history/versions?scope=ruleset").json()["items"]
    assert [i["hash"] for i in items] == [b, a] and items[0]["current"] and items[1]["baseline"]
    d = c.get(f"/api/v1/history/versions/diff?scope=ruleset&a={a}&b={b}").json()
    assert d["diff"]["added_rules"] == [{"object": "inet t/c", "rule": "udp dport 1195 accept"}]
    assert c.get(f"/api/v1/history/versions/{b}/text?scope=ruleset").text == B
    assert c.get("/api/v1/history/versions/diff?scope=ruleset&a=x&b=y").status_code == 422
    assert c.get("/api/v1/history/versions?scope=etc").status_code == 422
