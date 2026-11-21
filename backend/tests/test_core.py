import copy, os
import pytest
from pydantic import ValidationError
from fwcontrol.model import AddressObject, FirewallPolicy, NatRule, ServiceObject, PortRange, Zone, ConfigDocument
from fwcontrol.compiler import render, tag
from fwcontrol.analyzer import validate
from fwcontrol.simulator import Packet, simulate
from fwcontrol import gate

ROOT = os.geteuid() == 0


def test_gate_is_closed():
    assert gate.ADOPTION_AUTHORIZED is False
    assert gate.GATE_STATE == "ADOPTION_NOT_AUTHORIZED"
    for bad in ["", "root", "fwc-lab", "fwc-lab-A", "fwc-lab-x;rm", "../fwc-lab-x", "fwc-lab-" + "a" * 40]:
        with pytest.raises(gate.AdoptionNotAuthorized):
            gate.assert_lab_target(bad)
    assert gate.assert_lab_target("fwc-lab-fw") == "fwc-lab-fw"


def test_model_rejects_garbage():
    with pytest.raises(ValidationError):
        AddressObject(name="x", kind="NETWORK", value="10.0.0.1/24")  # host bits set
    with pytest.raises(ValidationError):
        ServiceObject(name="x", protocol="ICMP", ports=[PortRange(start=1, end=2)])
    with pytest.raises(ValidationError):
        Zone(name="SELF")
    with pytest.raises(ValidationError):
        Zone(name="z", interfaces=['eth0" accept'])
    with pytest.raises(ValidationError):
        NatRule(name="n", kind="DNAT", in_zones=["WAN"])  # missing translate_addr
    with pytest.raises(ValidationError):
        AddressObject(name="x", kind="ASN", value="AS99999999999")


def test_render_has_correlation_tags_and_atomic_replace(doc):
    c = render(doc)
    lines = c.text.splitlines()
    assert lines[1:4] == ["table inet fwcontrol", "delete table inet fwcontrol", "table inet fwcontrol {"]
    assert "flush ruleset" not in c.text
    for p in doc.policies:
        assert tag(p.id) in c.text
    assert "packet-too-big" in c.text  # RFC 4890 essentials


def test_comment_injection_is_neutralised(doc):
    object.__setattr__(doc.policies[0], "name", 'a" ; flush ruleset ; "')  # bypass validator on purpose
    line = next(l for l in render(doc).text.splitlines() if "flush ruleset" in l)
    assert line.endswith('comment "' + tag(doc.policies[0].id) + ' a  flush ruleset  "')
    assert line.count('"') == line.count('"')  and line.split("comment ", 1)[1].count('"') == 2


@pytest.mark.priv
@pytest.mark.skipif(not ROOT, reason="needs root for unshare -n")
def test_lab_document_valid_and_syntax_pass(doc):
    r = validate(doc, syntax_check=True)
    assert r.syntax == "PASS", r.syntax_output
    assert r.ok, r.to_dict()


def test_shadow_detection(doc):
    ssh = next(s for s in doc.services if s.name == "ssh")
    doc.policies.insert(0, FirewallPolicy(name="deny-lan-wan", src_zones=["LAN"], dst_zones=["WAN"], action="DROP"))
    r = validate(doc)
    codes = {(f.code, f.object_id) for f in r.findings}
    shadowed = [p for p in doc.policies if (("SHADOWED", p.id) in codes)]
    assert {p.name for p in shadowed} >= {"lan-internet"}
    assert not r.ok


def test_duplicate_detection(doc):
    p = doc.policies[0]
    doc.policies.append(FirewallPolicy(**{**p.dict(), "id": "00000000-0000-4000-8000-000000000001", "name": "dup"}))
    assert any(f.code == "DUPLICATE" for f in validate(doc).findings)


def test_management_lockout_detected(doc):
    doc.policies = [p for p in doc.policies if p.name != "mgmt-ssh"]
    r = validate(doc)
    assert any(f.code == "MANAGEMENT_LOCKOUT" for f in r.findings)
    assert not r.ok


def test_nat_collision(doc):
    pf = next(n for n in doc.nat if n.name == "pf-web")
    doc.nat.append(NatRule(**{**pf.dict(), "id": "00000000-0000-4000-8000-000000000002", "name": "pf-web-2",
                              "translate_addr": "10.20.0.11"}))
    assert any(f.code == "NAT_COLLISION" for f in validate(doc).findings)


def test_icmpv6_essentials_warning(doc):
    doc.settings.icmpv6_essentials = False
    assert any(f.code == "ICMPV6_ESSENTIALS_OFF" for f in validate(doc).findings)


@pytest.mark.parametrize("pkt,action,policy", [
    (dict(src="10.10.0.5", dst="8.8.8.8", proto="TCP", dport=443, in_iface="lan0"), "ACCEPT", "lan-internet"),
    (dict(src="10.10.0.5", dst="8.8.8.8", proto="TCP", dport=6900, in_iface="lan0"), "DROP", "block-torrent"),
    (dict(src="10.10.0.5", dst="198.51.100.7", proto="UDP", dport=53, in_iface="lan0"), "REJECT", "block-ext"),
    (dict(src="192.0.2.9", dst="203.0.113.2", proto="TCP", dport=22, in_iface="wan0"), "DROP", None),
    (dict(src="10.99.0.5", dst="10.99.0.1", proto="TCP", dport=22, in_iface="mgmt0"), "ACCEPT", "mgmt-ssh"),
    (dict(src="192.0.2.9", dst="203.0.113.2", proto="TCP", dport=443, in_iface="wan0"), "RATE_LIMIT", "wan-dmz-web"),
    (dict(src="2001:db8:9::9", dst="fd20:20::10", proto="ICMPV6", icmp_type="packet-too-big", in_iface="wan0"), "ACCEPT", None),
    (dict(src="10.10.0.5", dst="8.8.8.8", proto="TCP", dport=1, in_iface="lan0", ct_state="invalid"), "DROP", None),
])
def test_simulator(doc, pkt, action, policy):
    r = simulate(doc, Packet(**pkt))
    assert r.final_action == action
    assert r.matched_policy_name == policy


def test_hairpin_and_masquerade(doc):
    r = simulate(doc, Packet(src="10.10.0.5", dst="203.0.113.2", proto="TCP", dport=443, in_iface="lan0"))
    assert r.dnat == "10.20.0.10:443" and r.final_action == "ACCEPT" and "hairpin" in (r.snat or "")
    r = simulate(doc, Packet(src="10.10.0.5", dst="8.8.8.8", proto="TCP", dport=443, in_iface="lan0"))
    assert r.snat.startswith("masquerade (203.0.113.2")


def test_lockout_analysis_decisions(doc):
    from fwcontrol.changes import lockout_analysis
    assert lockout_analysis(doc, "127.0.0.1", [])["decision"] == "OK"                 # SSH tunnel / loopback
    assert lockout_analysis(doc, "not-an-ip", [])["decision"] == "UNVERIFIED"
    ok = lockout_analysis(doc, None, ["10.99.0.5:51000"])                              # SSH from MGMT allowed
    assert ok["decision"] == "OK"
    doc.policies = [p for p in doc.policies if p.name != "mgmt-ssh"]
    assert lockout_analysis(doc, None, ["10.99.0.5:51000"])["decision"] == "BLOCK_APPLY"
    assert lockout_analysis(doc, "127.0.0.1", ["10.99.0.5:51000"])["decision"] == "HIGH_RISK"


def test_cli_create_admin(tmp_path, monkeypatch, capsys):
    from fwcontrol import cli
    from fwcontrol.settings import Settings
    s = Settings(state_dir=str(tmp_path))           # Settings defaults are bound at import time
    monkeypatch.setattr(cli, "get_settings", lambda: s)
    monkeypatch.setattr(cli, "_as_service_user", lambda argv: None)
    assert cli.main(["bootstrap"]) == 0
    assert cli.main(["create-admin", "reserva.ti", "--display-name", "Admin reserva"]) == 0
    out = capsys.readouterr().out
    pw = [l.split(": ", 1)[1] for l in out.splitlines() if l.startswith("Senha one-time")][-1]
    assert cli.main(["create-admin", "reserva.ti"]) == 1          # no overwrite
    assert cli.main(["create-admin", "a b;rm"]) == 2              # invalid username
    from fwcontrol.db import DB
    from fwcontrol.security import Audit, Identity, SecretBox, AuthError
    db = DB(s.db_path)
    u = db.conn().execute("SELECT * FROM users WHERE username='reserva.ti'").fetchone()
    assert u["must_change_password"] == 1 and u["is_break_glass"] == 0 and pw not in u["password_hash"]
    roles = [r[0] for r in db.conn().execute("SELECT role FROM user_roles WHERE user_id=?", (u["id"],))]
    assert roles == ["SUPER_ADMIN"]
    ev = [tuple(r) for r in db.conn().execute("SELECT actor, action, result FROM audit WHERE target='reserva.ti'")]
    assert ev == [("cli:root", "user.create", "SUCCESS")]
    ident = Identity(db, SecretBox(s.key_path), Audit(db))
    # password works but MFA enrolment / password change still required (no full session before that)
    try:
        tok, csrf, info = ident.login("reserva.ti", pw)
        assert info.get("must_change_password") or not info.get("mfa_ok", True)
    except AuthError:
        pass
    assert Audit(db).verify()["ok"]


def test_cli_write_commands_run_as_service_user(monkeypatch):
    import pwd, types
    from fwcontrol import cli
    monkeypatch.setattr(pwd, "getpwnam", lambda n: types.SimpleNamespace(pw_uid=113))
    monkeypatch.setattr(cli.os, "geteuid", lambda: 1000)
    assert cli._as_service_user(["create-admin", "x"]) == 1        # ordinary user refused
    monkeypatch.setattr(cli.os, "geteuid", lambda: 113)
    assert cli._as_service_user(["create-admin", "x"]) is None     # already the service account
    seen = {}
    monkeypatch.setattr(cli.os, "geteuid", lambda: 0)
    monkeypatch.setattr(cli.os, "execvp", lambda f, args: seen.setdefault("args", args))
    cli._as_service_user(["create-admin", "x"])
    assert seen["args"][:4] == ["runuser", "-u", "fw-control", "--"] and seen["args"][-2:] == ["create-admin", "x"]
