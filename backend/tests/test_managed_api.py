"""API das regras do painel: permissões, reautenticação e auditoria (helper simulado)."""
import time

import pyotp

from test_writers_qos_api import STRONG, _client


def _c(tmp_path, monkeypatch, calls):
    from fwcontrol import apply_helper

    def fake(req, **kw):
        calls.append(req)
        op = req["op"]
        if op == "status":
            return {"ok": True, "active": {"rules": []}, "pending": None, "hooks": {}, "confirm_s": 120}
        if op == "plan":
            return {"ok": True, "rules": req["rules"], "script": "add chain ...", "changes": [{"op": "ADD"}], "warnings": [], "hooks": {}}
        if op == "apply":
            if req.get("domain", "rules") == "rules" and not req.get("rules"):
                return {"ok": False, "error": "nenhuma mudança", "kind": "VALIDATION"}
            return {"ok": True, "tx": "abcdef012345", "deadline": time.time() + 120, "confirm_s": 120, "changes": [{"op": "ADD"}]}
        return {"ok": True, "tx": req.get("tx")}
    monkeypatch.setattr(apply_helper, "client", fake)
    obs = tmp_path / "observed"
    obs.mkdir()
    monkeypatch.setenv("FWC_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.setenv("FWC_OBSERVED_DIR", str(obs))
    from fastapi.testclient import TestClient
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
    c.secret = secret
    return c


def test_plan_apply_confirm_rollback(tmp_path, monkeypatch):
    calls = []
    c = _c(tmp_path, monkeypatch, calls)
    h = {"X-CSRF-Token": c.cookies.get("fwc_csrf")}
    assert c.get("/api/v1/managed/rules").json()["gate"].startswith("FIREWALL_MANAGED_RULES=AUTHORIZED")
    assert c.post("/api/v1/managed/plan", json={"rules": [{"id": "r00001"}]}, headers=h).json()["script"] == "add chain ..."
    r = c.post("/api/v1/managed/apply", json={"rules": [{"id": "r00001"}], "reason": "teste"}, headers=h)
    assert r.status_code == 403 and not any(x["op"] == "apply" for x in calls)   # escrita em produção exige reautenticação
    nxt = pyotp.TOTP(c.secret).at(time.time() + 30)
    assert c.post("/api/v1/auth/reauth", json={"password": STRONG, "totp_code": nxt}, headers=h).status_code == 200
    r = c.post("/api/v1/managed/apply", json={"rules": [{"id": "r00001"}], "reason": "teste"}, headers=h)
    assert r.status_code == 200, r.text
    ap = next(x for x in calls if x["op"] == "apply")
    assert ap["author"] == "admin" and ap["reason"] == "teste"      # autor vem da sessão, nunca do corpo
    assert c.post("/api/v1/managed/apply", json={"rules": []}, headers=h).status_code == 422
    assert c.post(f"/api/v1/managed/confirm/{r.json()['tx']}", headers=h).status_code == 200
    assert c.post("/api/v1/managed/rollback/abcdef012345", headers=h).status_code == 200
    ev = [e["action"] for e in c.get("/api/v1/audit?limit=50").json().get("items", [])]
    assert {"firewall.managed.apply", "firewall.managed.confirm", "firewall.managed.rollback"} <= set(ev), ev


def test_helper_down_is_503(tmp_path, monkeypatch):
    from fwcontrol import apply_helper
    c = _client(tmp_path, monkeypatch, lambda o: None)
    monkeypatch.setattr(apply_helper, "client", lambda req, **kw: (_ for _ in ()).throw(FileNotFoundError("sock")))
    assert c.get("/api/v1/managed/rules").status_code == 503
