"""API de rotas/links: leitura, plano, aplicação com reautenticação e failover manual auditado (helper simulado)."""
import time

import pyotp

from test_managed_api import STRONG, _c


def test_links_flow(tmp_path, monkeypatch):
    calls = []
    c = _c(tmp_path, monkeypatch, calls)
    from fwcontrol import apply_helper
    base = apply_helper.client

    def fake(req, **kw):
        if req["op"] == "routes_status":
            calls.append(req)
            return {"ok": True, "active": {"doc": {"links": [], "failover": {"enabled": False}, "static_routes": []}},
                    "failover": {"on_backup": False}, "kernel": {"routes": [], "rules": []}, "problems": [], "confirm_s": 120}
        if req["op"] == "failover":
            calls.append(req)
            return {"ok": True, "on_backup": req["state"] == "backup"}
        if req["op"] == "plan":
            calls.append(req)
            return {"ok": True, "doc": req["doc"], "script": "ip -4 rule add ...", "changes": [{"op": "ADD"}], "warnings": []}
        return base(req, **kw)
    monkeypatch.setattr(apply_helper, "client", fake)
    h = {"X-CSRF-Token": c.cookies.get("fwc_csrf")}
    d = c.get("/api/v1/network/links").json()
    assert d["gate"].startswith("ROUTING_LINKS=AUTHORIZED") and d["health"] is None and d["candidates"] == []
    assert c.post("/api/v1/managed/routes/plan", json={"doc": {"links": []}}, headers=h).json()["script"].startswith("ip -4")
    r = c.post("/api/v1/managed/routes/apply", json={"doc": {"links": []}, "reason": "x"}, headers=h)
    assert r.status_code == 403                                            # reautenticação
    assert c.post("/api/v1/network/links/failover", json={"state": "backup", "reason": "teste"}, headers=h).status_code == 403
    nxt = pyotp.TOTP(c.secret).at(time.time() + 30)
    assert c.post("/api/v1/auth/reauth", json={"password": STRONG, "totp_code": nxt}, headers=h).status_code == 200
    r = c.post("/api/v1/managed/routes/apply", json={"doc": {"links": []}, "reason": "dois links"}, headers=h)
    assert r.status_code == 200, r.text
    ap = [x for x in calls if x["op"] == "apply"][-1]
    assert ap["domain"] == "routes" and ap["author"] == "admin"
    assert c.post("/api/v1/network/links/failover", json={"state": "sideways", "reason": "x"}, headers=h).status_code == 422
    assert c.post("/api/v1/network/links/failover", json={"state": "backup", "reason": "teste manual"}, headers=h).json()["on_backup"]
    ev = [e["action"] for e in c.get("/api/v1/audit?limit=50").json().get("items", [])]
    assert {"routing.managed.apply", "routing.failover.manual"} <= set(ev)
