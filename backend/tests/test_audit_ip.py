"""REQ D-01..D-05: IP real atrás do proxy confiável, proxy_ip registrado, mfa.enroll/logout com IP, cadeia íntegra."""
import pyotp
from fastapi.testclient import TestClient

STRONG = "Correct-Horse-Battery-77"


def _app(tmp_path, monkeypatch):
    monkeypatch.setenv("FWC_STATE_DIR", str(tmp_path / "state"))
    (tmp_path / "obs").mkdir()
    from fwcontrol.settings import Settings
    from fwcontrol.api.app import create_app
    app = create_app(Settings(state_dir=str(tmp_path / "state"), observed_dir=str(tmp_path / "obs")))
    return app, app.state.fwc


def test_proxy_chain_and_mfa_enroll_ip(tmp_path, monkeypatch):
    from fwcontrol.api import core
    monkeypatch.setattr(core, "TRUSTED_PROXIES", {"testclient"})   # o peer do TestClient faz o papel do Caddy local
    app, st = _app(tmp_path, monkeypatch)
    pw = st.identity.bootstrap_admin()
    c = TestClient(app, base_url="https://testserver")
    H = {"X-Real-IP": "192.168.50.11"}
    h = lambda: {**H, "X-CSRF-Token": c.cookies.get("fwc_csrf")}
    assert c.post("/api/v1/auth/login", json={"username": "admin", "password": pw}, headers=H).status_code == 200
    c.post("/api/v1/auth/password", json={"current_password": pw, "new_password": STRONG}, headers=h())
    sec = c.post("/api/v1/auth/mfa/enroll", headers=h()).json()["secret"]
    c.post("/api/v1/auth/mfa/confirm", json={"code": pyotp.TOTP(sec).now()}, headers=h())
    c.post("/api/v1/auth/logout", headers=h())
    rows = {r["action"]: (r["source_ip"], r["proxy_ip"]) for r in st.db.conn().execute("SELECT action, source_ip, proxy_ip FROM audit")}
    assert rows["auth.login"] == ("192.168.50.11", "testclient")
    assert rows["user.mfa.enroll"] == ("192.168.50.11", "testclient")       # D-04
    assert rows["auth.logout"] == ("192.168.50.11", "testclient")
    assert st.audit.verify()["ok"] is True                                    # cadeia íntegra com e sem proxy_ip


def test_untrusted_peer_cannot_spoof(tmp_path, monkeypatch):
    app, st = _app(tmp_path, monkeypatch)
    st.identity.bootstrap_admin()
    c = TestClient(app, base_url="https://testserver")        # peer 'testclient' NÃO é proxy confiável
    c.post("/api/v1/auth/login", json={"username": "nobody", "password": "x" * 12}, headers={"X-Real-IP": "10.0.0.1", "X-Forwarded-For": "10.0.0.2"})
    r = st.db.conn().execute("SELECT source_ip, proxy_ip FROM audit WHERE action='auth.login'").fetchone()
    assert r[1] is None and r[0] not in ("10.0.0.1", "10.0.0.2")       # cabeçalhos forjados ignorados
