"""Helper LDAP: estados reais, validação, senha só com bind OK (atômica, 600), nada de segredo na resposta."""
import json
import os
import stat

import pytest

from fwcontrol import ldap_helper as lh


def test_classify_states():
    assert lh.classify(0, "") == ("OK", None)
    assert lh.classify(49, "ldap_bind: Invalid credentials (49)\n additional info: 80090308: LdapErr: DSID-0C090447, data 52e, v4563") == ("LDAP_AUTH_FAILED", "52e")
    assert lh.classify(49, "... data 775, v4563")[1] == "775"
    assert lh.classify(255, "ldap_sasl_bind(SIMPLE): Can't contact LDAP server (-1) additional info: error:0A000086:SSL routines::certificate verify failed")[0] == "TLS_ERROR"
    assert lh.classify(255, "Can't contact LDAP server (-1)")[0] == "LDAP_UNREACHABLE"
    assert lh.classify(124, "timed out")[0] == "LDAP_UNREACHABLE"
    assert lh.classify(32, "No such object (32)")[0] == "LDAP_ERROR rc=32"


def test_validate_config():
    ok = lh.validate_config(lh.DEFAULTS)
    assert ok["server"].startswith("ldaps://")
    for bad in ({"server": "ldap://dc"}, {"server": "ldaps://dc;rm"}, {"base": "DC=a,(x)"}, {"bind_user": "svc vpn"}):
        with pytest.raises(ValueError):
            lh.validate_config({**lh.DEFAULTS, **bad})


@pytest.fixture
def fs(tmp_path, monkeypatch):
    monkeypatch.setattr(lh, "PASS_FILE", str(tmp_path / "mooo" / "svc.senha"))
    monkeypatch.setattr(lh, "CONFIG_FILE", str(tmp_path / "ldap.json"))
    (tmp_path / "mooo").mkdir()
    (tmp_path / "mooo" / "svc.senha").write_bytes(b"SenhaAtual")
    return tmp_path


def test_wrong_password_keeps_current(fs, monkeypatch):
    seen = {}

    def fake(cfg, passfile, filt, attrs, scope_base=False):
        seen["pw"] = open(passfile).read()
        seen["mode"] = stat.S_IMODE(os.stat(passfile).st_mode)
        return 49, "Invalid credentials (49) ... data 52e, v4563"
    monkeypatch.setattr(lh, "_search", fake)
    r = lh.op_set_password("Errada!")
    assert r == {"ok": False, "state": "LDAP_AUTH_FAILED", "ad_code": "52e", "ad_reason": "credencial inválida", "replaced": False}
    assert seen == {"pw": "Errada!", "mode": 0o600}                          # senha nova só em arquivo 0600 temporário
    assert open(lh.PASS_FILE, "rb").read() == b"SenhaAtual"                  # atual preservada
    assert "Errada" not in json.dumps(r)


def test_good_password_replaced_atomically(fs, monkeypatch):
    monkeypatch.setattr(lh, "_search", lambda *a, **k: (0, "dn: CN=GG_VPN_Usuarios"))
    r = lh.op_set_password("Nova-Senha-32")
    assert r["ok"] and r["replaced"] and "Nova" not in json.dumps(r)
    assert open(lh.PASS_FILE, "rb").read() == b"Nova-Senha-32"              # sem quebra de linha
    assert stat.S_IMODE(os.stat(lh.PASS_FILE).st_mode) == 0o600
    assert not [f for f in os.listdir(os.path.dirname(lh.PASS_FILE)) if f.startswith(".tmp-")]


def test_no_credential_file_state(fs):
    os.unlink(lh.PASS_FILE)
    assert lh.op_status()["state"] == "NO_CREDENTIAL_FILE"


def test_dispatch_rejects_extra_fields_and_newlines(fs):
    assert lh.dispatch({"op": "status", "x": 1}) == {"ok": False, "error": "bad request"}
    assert lh.op_set_password("a\nb")["state"] == "INVALID_INPUT"
    assert lh.op_set_config({**lh.DEFAULTS, "server": "ldap://x"})["ok"] is False
