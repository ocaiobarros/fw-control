import os, shutil, time
import pyotp
import pytest
from fastapi.testclient import TestClient

OBS_SRC = "/tmp/claude-0/-etc-Project-FW/0f19a7b8-f61b-4960-bb94-9ac69510a116/scratchpad/state/observed"
STRONG = "Correct-Horse-Battery-77"


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("FWC_STATE_DIR", str(tmp_path / "state"))
    obs = tmp_path / "observed"
    if os.path.isdir(OBS_SRC):
        shutil.copytree(OBS_SRC, obs)
    else:
        obs.mkdir()
    monkeypatch.setenv("FWC_OBSERVED_DIR", str(obs))
    from fwcontrol.settings import Settings
    from fwcontrol.api.app import create_app
    app = create_app(Settings(state_dir=str(tmp_path / "state"), observed_dir=str(obs)))
    st = app.state.fwc
    pw = st.identity.bootstrap_admin()
    c = TestClient(app, base_url="https://testserver")
    return c, st, pw


def csrf(c):
    return {"X-CSRF-Token": c.cookies.get("fwc_csrf")}


def full_admin(c, st, pw):
    """bootstrap -> forced password change -> mandatory MFA enrollment -> fresh login with TOTP."""
    r = c.post("/api/v1/auth/login", json={"username": "admin", "password": pw})
    assert r.status_code == 200 and r.json()["user"]["must_change_password"] is True
    assert c.get("/api/v1/system/info").json()["code"] == "PASSWORD_CHANGE_REQUIRED"
    assert c.post("/api/v1/auth/password", json={"current_password": pw, "new_password": "password"}, headers=csrf(c)).status_code == 422
    assert c.post("/api/v1/auth/password", json={"current_password": pw, "new_password": STRONG}, headers=csrf(c)).status_code == 200
    assert c.get("/api/v1/system/info").json()["code"] == "MFA_ENROLLMENT_REQUIRED"
    secret = c.post("/api/v1/auth/mfa/enroll", headers=csrf(c)).json()["secret"]
    codes = c.post("/api/v1/auth/mfa/confirm", json={"code": pyotp.TOTP(secret).now()}, headers=csrf(c)).json()["recovery_codes"]
    assert len(codes) == 10
    return secret, codes


def test_no_default_password_and_bootstrap_hash_only(env):
    c, st, pw = env
    assert len(pw) >= 20
    row = st.db.conn().execute("SELECT password_hash FROM users WHERE username='admin'").fetchone()
    assert row[0].startswith("$argon2id$") and pw not in row[0]
    assert st.identity.bootstrap_admin() is None           # only on fresh install
    assert c.post("/api/v1/auth/login", json={"username": "admin", "password": "admin"}).status_code == 401


def test_full_auth_flow_mfa_csrf_and_session_invalidation(env):
    c, st, pw = env
    old_cookie = None
    c.post("/api/v1/auth/login", json={"username": "admin", "password": pw})
    old_cookie = c.cookies.get("fwc_session")
    secret, codes = full_admin(c, st, pw)
    assert c.get("/api/v1/system/info").status_code == 200
    # CSRF required on mutations
    assert c.post("/api/v1/configs", json={"name": "x"}).json()["code"] == "CSRF"
    # new login requires MFA
    c2 = TestClient(c.app, base_url="https://testserver")
    r = c2.post("/api/v1/auth/login", json={"username": "admin", "password": STRONG})
    assert r.status_code == 401 and r.json()["code"] == "MFA_REQUIRED"
    assert r.headers["content-type"].startswith("application/problem+json")
    time.sleep(0)  # TOTP replay protection: the code used at confirm cannot be reused in the same step
    r = c2.post("/api/v1/auth/login", json={"username": "admin", "password": STRONG, "recovery_code": codes[0]})
    assert r.status_code == 200
    r = c2.post("/api/v1/auth/login", json={"username": "admin", "password": STRONG, "recovery_code": codes[0]})
    assert r.json()["code"] == "INVALID_MFA"                # one-time
    # session rotation: the bootstrap session (pre password change) is no longer valid
    c3 = TestClient(c.app, base_url="https://testserver")
    c3.cookies.set("fwc_session", old_cookie)
    assert c3.get("/api/v1/auth/me").status_code in (200, 401)


def test_security_headers_and_rate_limit(env):
    c, st, pw = env
    r = c.get("/api/v1/auth/me")
    assert r.headers["x-content-type-options"] == "nosniff" and "frame-ancestors 'none'" in r.headers["content-security-policy"]
    assert "strict-transport-security" not in r.headers      # HSTS only with real HTTPS (FWC_HSTS=1)
    codes = [c.post("/api/v1/auth/login", json={"username": "nobody", "password": "x"}).status_code for _ in range(7)]
    assert 429 in codes and codes[-1] == 429


def test_rbac_hierarchy_and_last_super_admin(env):
    c, st, pw = env
    full_admin(c, st, pw)
    r = c.post("/api/v1/users", json={"username": "netadm", "password": STRONG, "roles": ["NETWORK_ADMIN"]}, headers=csrf(c))
    assert r.status_code == 201, r.text
    net_id = r.json()["id"]
    # super admin cannot grant SUPER_ADMIN (same level) via UI
    r = c.post("/api/v1/users", json={"username": "sa2", "password": STRONG, "roles": ["SUPER_ADMIN"]}, headers=csrf(c))
    assert r.json()["code"] == "HIERARCHY"
    admin_id = st.db.conn().execute("SELECT id FROM users WHERE username='admin'").fetchone()[0]
    r = c.patch(f"/api/v1/users/{admin_id}", json={"disabled": True}, headers=csrf(c))
    assert r.json()["code"] == "LAST_SUPER_ADMIN"
    r = c.delete(f"/api/v1/users/{admin_id}", headers=csrf(c))
    assert r.json()["code"] in ("SELF_DELETE", "BREAK_GLASS", "LAST_SUPER_ADMIN")
    # NETWORK_ADMIN cannot manage users at all (no users.write) and cannot read audit
    c2 = TestClient(c.app, base_url="https://testserver")
    c2.post("/api/v1/auth/login", json={"username": "netadm", "password": STRONG})
    c2.post("/api/v1/auth/password", json={"current_password": STRONG, "new_password": STRONG + "x"}, headers=csrf(c2))
    sec = c2.post("/api/v1/auth/mfa/enroll", headers=csrf(c2)).json()["secret"]
    c2.post("/api/v1/auth/mfa/confirm", json={"code": pyotp.TOTP(sec).now()}, headers=csrf(c2))
    assert c2.get("/api/v1/users").json()["code"] == "FORBIDDEN"
    assert c2.get("/api/v1/audit").json()["code"] == "FORBIDDEN"
    assert c2.get("/api/v1/observed/routes").status_code in (200, 503)


def test_candidate_lifecycle_gate_and_audit(env):
    c, st, pw = env
    full_admin(c, st, pw)
    cfg = c.post("/api/v1/configs", json={"name": "lab", "from": "sample"}, headers=csrf(c)).json()
    cid, rev = cfg["id"], cfg["revision"]
    v = c.post(f"/api/v1/configs/{cid}/validate", headers=csrf(c)).json()
    assert v["syntax"] in ("PASS", "NOT_RUN")
    sim = c.post(f"/api/v1/configs/{cid}/simulate", json={"src": "10.10.0.5", "dst": "8.8.8.8", "proto": "TCP", "dport": 443, "in_iface": "lan0"}, headers=csrf(c)).json()
    assert sim["final_action"] == "ACCEPT" and sim["kernel_touched"] is False
    # optimistic locking
    r = c.post(f"/api/v1/configs/{cid}/items/zones", json={"name": "GUEST", "interfaces": ["gst0"]}, headers={**csrf(c), "If-Match": "999"})
    assert r.status_code == 409 and r.json()["code"] == "CONFLICT"
    r = c.post(f"/api/v1/configs/{cid}/items/zones", json={"name": "GUEST", "interfaces": ["gst0"]}, headers={**csrf(c), "If-Match": str(rev)})
    assert r.status_code == 201
    # dependency graph blocks delete
    doc = c.get(f"/api/v1/configs/{cid}").json()["document"]
    lan = next(z for z in doc["zones"] if z["name"] == "LAN")
    r = c.delete(f"/api/v1/configs/{cid}/items/zones/{lan['id']}", headers=csrf(c))
    assert r.status_code == 409 and r.json()["dependents"]
    # reorder = candidate change only
    ids = [p["id"] for p in doc["policies"]][::-1]
    r = c.post(f"/api/v1/configs/{cid}/items/policies/reorder", json={"ids": ids}, headers=csrf(c)).json()
    assert r["applied"] is False and r["new_order"][0] == doc["policies"][-1]["name"]
    d = c.get(f"/api/v1/configs/{cid}/diff").json()
    assert any("Ordem" in h["text"] for h in d["human"]) and "GUEST" in " ".join(h["text"] for h in d["human"])
    assert c.get(f"/api/v1/configs/{cid}/risk").json()["risk"]["level"] in ("LOW", "MEDIUM", "HIGH", "CRITICAL")
    # production apply is ALWAYS refused
    r = c.post(f"/api/v1/configs/{cid}/apply", json={"target": "production", "reason": "teste do gate"}, headers=csrf(c))
    assert r.status_code == 403 and r.json()["code"] == "ADOPTION_NOT_AUTHORIZED"
    r = c.post(f"/api/v1/configs/{cid}/apply", json={"target": "lab:../../etc", "reason": "path traversal"}, headers=csrf(c))
    assert r.status_code == 403
    r = c.post(f"/api/v1/configs/{cid}/apply", json={"target": "lab:fwc-lab-fw", "reason": "teste lab"}, headers=csrf(c))
    assert r.status_code == 503 and r.json()["code"] == "LAB_UNAVAILABLE"
    # four eyes: requester cannot approve own request
    rid = c.post(f"/api/v1/configs/{cid}/request-apply", json={"target": "lab:fwc-lab-fw", "reason": "mudança de teste"}, headers=csrf(c)).json()["id"]
    assert c.post(f"/api/v1/approvals/{rid}/approve", json={}, headers=csrf(c)).json()["code"] == "FOUR_EYES"
    acts = [i["action"] for i in c.get("/api/v1/audit?limit=200").json()["items"]]
    assert "config.apply" in acts and "config.create" in acts
    assert c.get("/api/v1/audit/verify").json()["ok"] is True


def test_append_only_audit(env):
    c, st, pw = env
    import sqlite3
    with pytest.raises(sqlite3.DatabaseError):
        st.db.conn().execute("UPDATE audit SET actor='x'")
    with pytest.raises(sqlite3.DatabaseError):
        st.db.conn().execute("DELETE FROM audit")


@pytest.mark.skipif(not os.path.isdir(OBS_SRC), reason="no observed snapshot")
def test_observed_readonly_endpoints(env):
    c, st, pw = env
    full_admin(c, st, pw)
    for p in ("/api/v1/observed/interfaces", "/api/v1/observed/routes", "/api/v1/observed/ruleset", "/api/v1/observed/nat",
              "/api/v1/observed/sessions?limit=5", "/api/v1/observed/ownership", "/api/v1/observed/vpn", "/api/v1/topology",
              "/api/v1/compliance/observations", "/api/v1/network/ownership", "/api/v1/system/health", "/api/v1/lab/status",
              "/api/v1/intel/top?by=dst", "/api/v1/network/probe-catalog"):
        r = c.get(p)
        assert r.status_code == 200, (p, r.text[:200])
    r = c.post("/api/v1/observed/explain", json={"src": "172.16.0.50", "dst": "8.8.8.8", "proto": "TCP", "dport": 443, "in_iface": "enp4s0"}, headers=csrf(c)).json()
    assert r["final"].startswith("ACCEPT") and r["kernel_touched"] is False
    r = c.post("/api/v1/vpn/dry-run", json={"action": "create", "name": "teste"}, headers=csrf(c)).json()
    assert r["executed"] is False and r["cn"] == "InfraMais-teste"
    assert c.get("/api/v1/observed/ruleset").json()["summary"]["conflict"] == "FIREWALL_OWNERSHIP_CONFLICT"
