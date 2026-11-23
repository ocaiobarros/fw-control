"""VPN por certificado: helper (com mooo-vpn falso) e API (reauth, auditoria, validação, download)."""
import json, textwrap, time

import pyotp
import pytest
from fastapi.testclient import TestClient

from fwcontrol import timeutil, vpn_pki_helper as vh

FAKE = textwrap.dedent('''
    import re
    PREFIXO = "InfraMais-"; REMOTE = "vpn.example"; REMOTE2 = "192.0.2.1"
    STATE = {"InfraMais-ana": "ativo", "InfraMais-velho": "revogado"}
    LOG = []
    def cn_de(n):
        n = n.strip()
        if n.startswith(PREFIXO): n = n[len(PREFIXO):]
        if not re.match(r"^[A-Za-z0-9._-]{2,40}$", n): raise ValueError("nome invalido")
        return PREFIXO + n
    def usuarios(): return dict(STATE)
    def conectados(): return {"InfraMais-ana": {"real": "198.51.100.7", "vpn": "192.168.50.2", "desde": "2026-11-23 10:00:00"}}
    def criar(nome, quem="cli"):
        cn = cn_de(nome)
        if STATE.get(cn) == "ativo": raise ValueError(cn + " ja existe e esta ativo")
        STATE[cn] = "ativo"; LOG.append(("criar", cn, quem)); return cn
    def revogar(nome, quem="cli"):
        cn = cn_de(nome)
        if STATE.get(cn) != "ativo": raise ValueError(cn + " nao esta ativo")
        STATE[cn] = "revogado"; LOG.append(("revogar", cn, quem)); return cn
    def perfil(cn): return "client\\n<key>\\nPRIVATE\\n</key>\\n"
    def registra(acao, quem="cli"): LOG.append((acao, quem))
''')


@pytest.fixture
def fake_tool(tmp_path, monkeypatch):
    p = tmp_path / "mooo-vpn"
    p.write_text(FAKE)
    monkeypatch.setattr(vh, "MOOO_VPN", str(p))
    monkeypatch.setattr(vh, "_mod", None)
    return vh.tool()


def test_helper_list_create_revoke_profile(fake_tool):
    l = vh.dispatch({"op": "list"})
    assert l["ok"] and [u["cn"] for u in l["users"]] == ["InfraMais-ana", "InfraMais-velho"]
    assert l["users"][0]["connected"] and l["users"][0]["real_ip"] == "198.51.100.7"
    assert vh.dispatch({"op": "create", "name": "joao", "author": "admin"}) == {"ok": True, "cn": "InfraMais-joao"}
    assert ("criar", "InfraMais-joao", "admin@fwcontrol") in fake_tool.LOG
    assert vh.dispatch({"op": "create", "name": "joao", "author": "admin"})["kind"] == "VALIDATION"   # já ativo
    p = vh.dispatch({"op": "profile", "name": "InfraMais-joao", "author": "admin"})
    assert p["ok"] and "<key>" in p["ovpn"]
    assert vh.dispatch({"op": "revoke", "name": "joao", "author": "admin"})["cn"] == "InfraMais-joao"
    assert vh.dispatch({"op": "profile", "name": "joao", "author": "admin"})["kind"] == "VALIDATION"  # revogado: sem perfil


@pytest.mark.parametrize("req", [
    {"op": "create", "name": "a; rm -rf /", "author": "admin"},
    {"op": "create", "name": "../../etc", "author": "admin"},
    {"op": "create", "name": "ok", "author": "bad author"},
    {"op": "create", "name": "ok", "author": "admin", "extra": 1},
    {"op": "shell", "name": "ok"},
    ["not", "a", "dict"],
])
def test_helper_rejects_bad_input(fake_tool, req):
    r = vh.dispatch(req)
    assert r["ok"] is False
    assert not any(e[0] == "criar" for e in fake_tool.LOG)


STRONG = "Correct-Horse-Battery-77"


@pytest.fixture
def api(tmp_path, monkeypatch, fake_tool):
    obs = tmp_path / "observed"; obs.mkdir()
    monkeypatch.setenv("FWC_STATE_DIR", str(tmp_path / "state"))
    monkeypatch.setenv("FWC_OBSERVED_DIR", str(obs))
    monkeypatch.setattr(vh, "client", lambda req, path=None, timeout=120: json.loads(json.dumps(vh.dispatch(req))))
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
    return c, h, app.state.fwc, secret


def test_api_flow_create_download_revoke(api):
    c, h, st, secret = api
    u = c.get("/api/v1/vpn/users").json()
    assert u["users"][0]["cn"] == "InfraMais-ana"
    r = c.post("/api/v1/vpn/users", json={"name": "cliente.novo"}, headers=h())
    if r.status_code == 403:                      # reautenticação exigida (janela de 15 min)
        assert r.json()["code"] == "REAUTH_REQUIRED" if "code" in r.json() else True
        nxt = pyotp.TOTP(secret).at(time.time() + 30)
        assert c.post("/api/v1/auth/reauth", json={"password": STRONG, "totp_code": nxt}, headers=h()).status_code == 200
        r = c.post("/api/v1/vpn/users", json={"name": "cliente.novo"}, headers=h())
    assert r.status_code == 200, r.text
    assert r.json() == {"created": "InfraMais-cliente.novo"}
    d = c.post("/api/v1/vpn/users/cliente.novo/profile", headers=h())
    assert d.status_code == 200 and "<key>" in d.text
    assert d.headers["cache-control"] == "no-store" and 'filename="InfraMais-cliente.novo.ovpn"' in d.headers["content-disposition"]
    assert c.post("/api/v1/vpn/users/ana/revoke", json={"reason": "cliente encerrou contrato"}, headers=h()).json()["revoked"] == "InfraMais-ana"
    assert c.post("/api/v1/vpn/users/ana/revoke", json={"reason": "de novo"}, headers=h()).status_code == 422
    assert c.post("/api/v1/vpn/users", json={"name": "x y"}, headers=h()).status_code == 422
    rows = st.db.conn().execute("SELECT action, result, target FROM audit WHERE action LIKE 'vpn.user.%' ORDER BY id").fetchall()
    acts = [tuple(r) for r in rows]
    assert ("vpn.user.create", "SUCCESS", "InfraMais-cliente.novo") in acts
    assert ("vpn.user.profile.download", "SUCCESS", "InfraMais-cliente.novo") in acts
    assert ("vpn.user.revoke", "SUCCESS", "InfraMais-ana") in acts
    dump = json.dumps([list(r) for r in st.db.conn().execute("SELECT * FROM audit").fetchall()])
    assert "PRIVATE" not in dump                      # o conteúdo do perfil nunca vai para a auditoria


def test_gate_catalog_marks_lifecycle_authorized():
    from fwcontrol import gate
    g = {x["name"]: x for x in gate.gate_catalog()}
    assert g["VPN_CLIENT_LIFECYCLE"]["state"] == "AUTHORIZED"


JOURNAL = "\n".join(json.dumps({"__REALTIME_TIMESTAMP": str(ts), "MESSAGE": m}) for ts, m in [
    (1_000_000_000, "InfraMais-ana/198.51.100.7:4000 MULTI_sva: pool returned IPv4=192.168.50.9, IPv6=(Not enabled)"),   # mesma marca: antes
    (1_000_000_000, "198.51.100.7:4000 [InfraMais-ana] Peer Connection Initiated with [AF_INET]198.51.100.7:4000"),
    (1_060_000_000, "InfraMais-ana/198.51.100.7:4000 [InfraMais-ana] Inactivity timeout (--ping-restart), restarting"),
    (1_060_000_001, "InfraMais-ana/198.51.100.7:4000 SIGUSR1[soft,ping-restart] received, client-instance restarting"),
    (2_000_000_000, "203.0.113.5:5000 [InfraMais-bob] Peer Connection Initiated with [AF_INET]203.0.113.5:5000"),
    (3_000_000_000, "192.0.2.9:6000 [InfraMais-eve] Peer Connection Initiated with [AF_INET]192.0.2.9:6000"),
    (3_000_000_000, "garbage line"),
])


def test_cert_log_sessions_and_reconcile():
    from fwcontrol import vpn_cert_log as v
    ev = v.parse_events(JOURNAL)
    assert [e["type"] for e in ev][:2] == ["CONNECT", "VPN_IP"]          # ordem corrigida no mesmo timestamp
    con = {("InfraMais-bob", "203.0.113.5:5000"): {"bytes_received": 10, "bytes_sent": 20}}
    s = {x["user"]: x for x in v.summarize(ev, connected=con)["sessions"]}
    assert s["InfraMais-ana"]["vpn_ip"] == "192.168.50.9" and s["InfraMais-ana"]["duration_s"] == 60
    assert s["InfraMais-ana"]["end_reason"].startswith("inatividade")
    assert s["InfraMais-bob"]["open"] and s["InfraMais-bob"]["rx"] == 10
    assert s["InfraMais-eve"].get("end_unknown") and not s["InfraMais-eve"].get("open") and s["InfraMais-eve"]["end_us"] is None
    csv_ = v.to_csv(list(s.values()))
    assert "fim nao registrado" in csv_ and "aberta" in csv_


def test_history_api(api, tmp_path):
    c, h, st, secret = api
    from fwcontrol import vpn_cert_log as v
    assert c.get("/api/v1/vpn/history").status_code == 503
    import time as t
    now = int(t.time() * 1e6)
    ev = [{**e, "ts_us": now - 3600_000_000 + i} for i, e in enumerate(v.parse_events(JOURNAL))]
    obs = st.observed
    import os
    with open(os.path.join(obs.dir if hasattr(obs, "dir") else obs.path, "vpn_cert_history.json"), "w") as f:
        json.dump({"collected_at": timeutil.iso(), "data": ev}, f)
    r = c.get("/api/v1/vpn/history?since_hours=24").json()
    assert r["total_sessions"] == 3 and r["reconciled_with_status"] is False
    assert c.get("/api/v1/vpn/history?user=ana").json()["total_sessions"] == 1
    assert c.get("/api/v1/vpn/history?user=a;b").status_code == 422
    assert c.get("/api/v1/vpn/history.csv?user=ana").text.startswith("usuario,")


def test_same_cn_new_connection_replaces_previous():
    from fwcontrol import vpn_cert_log as v
    j = "\n".join(json.dumps({"__REALTIME_TIMESTAMP": str(t), "MESSAGE": m}) for t, m in [
        (1_000_000, "198.51.100.7:11539 [InfraMais-ro] Peer Connection Initiated with [AF_INET]198.51.100.7:11539"),
        (1_000_000, "InfraMais-ro/198.51.100.7:11539 MULTI_sva: pool returned IPv4=192.168.50.12, IPv6=(Not enabled)"),
        (11_000_000, "198.51.100.7:11425 [InfraMais-ro] Peer Connection Initiated with [AF_INET]198.51.100.7:11425"),
        (611_000_000, "InfraMais-ro/198.51.100.7:11425 [InfraMais-ro] Inactivity timeout (--ping-restart), restarting")])
    s = v.sessions(v.parse_events(j))
    assert len(s) == 2 and not any(x.get("open") for x in s)
    first, second = sorted(s, key=lambda x: x["start_us"])
    assert first["end_reason"].startswith("substituída") and first["duration_s"] == 10
    assert second["vpn_ip"] == "192.168.50.12" and second["duration_s"] == 600
