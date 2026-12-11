"""Exceções de DNS por origem: cópia fiel da view da máquina + transparent só nos nomes liberados; nunca libera a lista
geral; falha do unbound-checkconf/reload restaura o arquivo anterior; desfazer volta o arquivo byte a byte."""
import subprocess
import time

import pyotp
import pytest

from fwcontrol import dnsexc
from fwcontrol.apply_helper import Helper, dispatch

MAIN = 'include-toplevel: "{d}/*.conf"\n'
INFRA = """server:
    access-control: 127.0.0.0/8 allow
    access-control: 172.16.0.0/23 allow
    access-control: 172.16.1.0/24 allow   # restrito
    access-control: 0.0.0.0/0 refuse
    access-control-view: 172.16.1.0/24 restrito
    include: "{d}/../blocklist.conf"
view:
    name: "restrito"
    view-first: yes  # resto cai na lista geral
    local-zone: "facebook.com." always_nxdomain
    local-zone: "tiktok.com." always_nxdomain
    local-data: "intranet.local. A 172.16.0.10"
"""
BLOCK = 'local-zone: "malware.example." always_nxdomain\n'
HEL = {"id": "helena", "name": "Helena WhatsApp", "src": "172.16.1.204", "domains": ["Graph.Facebook.com.", "star.c10r.facebook.com"]}


def _base(tmp_path, with_global=True):
    d = tmp_path / "conf.d"
    d.mkdir(exist_ok=True)
    (tmp_path / "unbound.conf").write_text(MAIN.format(d=d))
    (d / "inframais.conf").write_text(INFRA.format(d=d))
    (tmp_path / "blocklist.conf").write_text(BLOCK)
    return d, dnsexc.read_config(str(d), str(tmp_path / "unbound.conf"), with_global)


def test_render_copies_base_view_and_only_opens_listed_names(tmp_path):
    _d, b = _base(tmp_path)
    n, w = dnsexc.normalize({"exceptions": [HEL]}, b)
    assert n["exceptions"][0]["domains"] == ["graph.facebook.com", "star.c10r.facebook.com"] and w == []
    t = dnsexc.render(n, b)
    assert "access-control: 172.16.1.204/32 allow" in t and "access-control-view: 172.16.1.204/32 fwc-helena" in t
    assert 'local-zone: "facebook.com." always_nxdomain' in t and 'local-zone: "tiktok.com." always_nxdomain' in t
    assert 'local-data: "intranet.local. A 172.16.0.10"' in t and "view-first: yes" in t
    assert 'local-zone: "graph.facebook.com." transparent' in t
    assert "restrito\"" not in t.split("view:")[1]            # a view original não é redefinida
    assert dnsexc.render({"exceptions": []}, b).count("server:") == 0


@pytest.mark.parametrize("exc,msg", [
    ({**HEL, "domains": ["x.malware.example"]}, "lista de bloqueio GERAL"),
    ({**HEL, "src": "172.16.0.9"}, "não recebe nenhuma view"),
    ({**HEL, "src": "172.16.1.0/24"}, "IP da máquina inválido"),
    ({**HEL, "domains": ["*"]}, "nome inválido"),
    ({**HEL, "domains": ["bad name.com"]}, "nome inválido"),
    ({**HEL, "name": 'a"b'}, "descrição"),
    ({**HEL, "domains": []}, "de 1 a"),
])
def test_validation(tmp_path, exc, msg):
    _d, b = _base(tmp_path)
    with pytest.raises(dnsexc.Invalid, match=msg):
        dnsexc.normalize({"exceptions": [exc]}, b)


def test_duplicate_source_and_warnings(tmp_path):
    _d, b = _base(tmp_path)
    with pytest.raises(dnsexc.Invalid, match="já tem outra exceção"):
        dnsexc.normalize({"exceptions": [HEL, {**HEL, "id": "outra"}]}, b)
    _n, w = dnsexc.normalize({"exceptions": [{**HEL, "domains": ["google.com", "facebook.com"]}]}, b)
    assert any("não está bloqueado" in x for x in w) and any("INTEIRO" in x for x in w)
    t = dnsexc.render(_n, b)
    assert 'local-zone: "facebook.com." always_nxdomain' not in t and 'local-zone: "facebook.com." transparent' in t


def test_recent_parses_unbound_log():
    lines = ["Dec 11 16:23:44 unbound[793313:1] info: facebook.com. always_nxdomain 172.16.1.204@56747 graph.facebook.com. A IN",
             "Dec 11 16:23:45 unbound[793313:1] info: facebook.com. always_nxdomain 172.16.1.204@56747 graph.facebook.com. AAAA IN",
             "Dec 11 16:23:46 unbound[793313:1] info: facebook.com. always_nxdomain 172.16.1.9@1 x.facebook.com. A IN",
             "Dec 11 16:23:47 unbound[793313:0] info: 172.16.1.204 graph.facebook.com. A IN"]
    r = dnsexc.recent(lines, "172.16.1.204")
    assert r["queries"] == 1 and r["blocked"] == [{"name": "graph.facebook.com", "zone": "facebook.com", "type": "always_nxdomain",
                                                    "count": 2, "last": "Dec 11 16:23:45"}]


class FakeUnbound:
    def __init__(self):
        self.calls, self.fail_check, self.fail_reload, self.loaded = [], False, False, ""

    def __call__(self, argv, stdin=None):
        self.calls.append(argv)
        out, rc = "", 0
        if argv[0] == "unbound-checkconf":
            rc = 1 if self.fail_check else 0
        elif argv[:2] == ["unbound-control", "reload_keep_cache"]:
            rc = 1 if self.fail_reload else 0
            out = "ok\n"
        elif argv[:2] == ["unbound-control", "view_list_local_zones"]:
            out = "facebook.com. always_nxdomain\ngraph.facebook.com. transparent\nstar.c10r.facebook.com. transparent\n"
        elif argv[0] == "systemd-run" or argv[0] == "systemctl":
            pass
        return subprocess.CompletedProcess(argv, rc, out, "erro simulado" if rc else "")


def _helper(tmp_path):
    d, _b = _base(tmp_path)
    fake = FakeUnbound()
    t = [1000.0]
    h = Helper(runner=fake, state=str(tmp_path / "st"), ifaces=lambda: {"lo"}, kmod=lambda x: (True, []), now=lambda: t[0],
               dns_dir=str(d), dns_main=str(tmp_path / "unbound.conf"), dns_log=str(tmp_path / "log"))
    return h, fake, d, t


def test_apply_pending_confirm_and_rollback_restores_bytes(tmp_path):
    h, fake, d, _t = _helper(tmp_path)
    f = d / dnsexc.CONF_NAME
    f.write_text("# arquivo manual anterior\n")
    st = dispatch(h, {"op": "dns_status"})
    assert st["ok"] and st["drift"] == "o arquivo existe mas ainda não é gerenciado pelo painel"
    r = dispatch(h, {"op": "apply", "domain": "dns", "doc": {"exceptions": [HEL]}, "author": "ti.claude", "reason": "helena"})
    assert r["ok"], r
    assert "fwc-helena" in f.read_text() and oct(f.stat().st_mode & 0o777) == "0o644"
    assert any(c[:1] == ["systemd-run"] and any("ReadWritePaths=-" in x for x in c) for c in fake.calls)
    assert dispatch(h, {"op": "status"})["pending"]["domain"] == "dns"
    assert dispatch(h, {"op": "rollback", "tx": r["tx"], "author": "ti.claude"})["restored"]
    assert f.read_text() == "# arquivo manual anterior\n"
    r = dispatch(h, {"op": "apply", "domain": "dns", "doc": {"exceptions": [HEL]}, "author": "ti.claude"})
    assert dispatch(h, {"op": "confirm", "tx": r["tx"], "author": "ti.claude"})["committed"]
    st = dispatch(h, {"op": "dns_status"})
    assert st["drift"] is None and st["active"]["doc"]["exceptions"][0]["src"] == "172.16.1.204"
    assert st["views"] == [{"net": "172.16.1.0/24", "view": "restrito", "view_first": True, "blocked": ["facebook.com", "tiktok.com"]}]
    assert dispatch(h, {"op": "apply", "domain": "dns", "doc": {"exceptions": [HEL]}, "author": "x"})["error"].startswith("nenhuma mudança")


def test_checkconf_or_reload_failure_keeps_previous_file(tmp_path):
    h, fake, d, _t = _helper(tmp_path)
    f = d / dnsexc.CONF_NAME
    fake.fail_check = True
    r = dispatch(h, {"op": "apply", "domain": "dns", "doc": {"exceptions": [HEL]}, "author": "ti.claude"})
    assert not r["ok"] and not f.exists() and dispatch(h, {"op": "status"})["pending"] is None
    fake.fail_check, fake.fail_reload = False, True
    r = dispatch(h, {"op": "apply", "domain": "dns", "doc": {"exceptions": [HEL]}, "author": "ti.claude"})
    assert not r["ok"] and not f.exists()
    assert not list(d.glob("*.fwc-new"))


def test_verify_failure_rolls_back(tmp_path):
    h, fake, d, _t = _helper(tmp_path)
    r = dispatch(h, {"op": "apply", "domain": "dns", "doc": {"exceptions": [{**HEL, "domains": ["web.facebook.com"]}]}, "author": "a.b"})
    assert not r["ok"] and "não carregou" in r["error"] and not (d / dnsexc.CONF_NAME).exists()


def test_recent_op_validates_src(tmp_path):
    h, _f, _d, _t = _helper(tmp_path)
    (tmp_path / "log").write_text("cabeçalho cortado\nDec 11 16:23:44 unbound[1:1] info: facebook.com. always_nxdomain "
                                  "172.16.1.204@5 graph.facebook.com. A IN\n")
    assert dispatch(h, {"op": "dns_recent", "src": "172.16.1.204"})["blocked"][0]["count"] == 1
    assert dispatch(h, {"op": "dns_recent", "src": "1.2.3.4; rm"})["kind"] == "VALIDATION"


def test_api_flow_requires_reauth_and_audits(tmp_path, monkeypatch):
    from test_managed_api import STRONG, _c
    calls = []
    c = _c(tmp_path, monkeypatch, calls)
    from fwcontrol import apply_helper
    base = apply_helper.client

    def fake(req, **kw):
        if req["op"] == "dns_status":
            return {"ok": True, "active": {"doc": {"exceptions": []}}, "views": [], "file": "/x", "file_exists": False,
                    "drift": None, "error": None, "confirm_s": 120}
        if req["op"] == "dns_recent":
            return {"ok": True, "src": req["src"], "queries": 0, "blocked": [], "from": None, "to": None}
        if req["op"] == "plan":
            calls.append(req)
            return {"ok": True, "doc": req["doc"], "script": "server:", "changes": [{"op": "ADD"}], "warnings": []}
        return base(req, **kw)
    monkeypatch.setattr(apply_helper, "client", fake)
    h = {"X-CSRF-Token": c.cookies.get("fwc_csrf")}
    assert c.get("/api/v1/dns/exceptions").json()["gate"].startswith("DNS_EXCEPTIONS=AUTHORIZED")
    assert c.get("/api/v1/dns/exceptions/recent", params={"src": "x;y"}).status_code == 422
    assert c.get("/api/v1/dns/exceptions/recent", params={"src": "172.16.1.204"}).json()["src"] == "172.16.1.204"
    assert c.post("/api/v1/managed/dns/plan", json={"doc": {"exceptions": []}}, headers=h).json()["script"] == "server:"
    assert c.post("/api/v1/managed/dns/apply", json={"doc": {"exceptions": []}, "reason": "x"}, headers=h).status_code == 403
    nxt = pyotp.TOTP(c.secret).at(time.time() + 30)
    assert c.post("/api/v1/auth/reauth", json={"password": STRONG, "totp_code": nxt}, headers=h).status_code == 200
    r = c.post("/api/v1/managed/dns/apply", json={"doc": {"exceptions": []}, "reason": "helena"}, headers=h)
    assert r.status_code == 200, r.text
    ap = [x for x in calls if x["op"] == "apply"][-1]
    assert ap["domain"] == "dns" and ap["author"] == "admin"
    ev = [e["action"] for e in c.get("/api/v1/audit?limit=50").json().get("items", [])]
    assert "dns.exceptions.apply" in ev
