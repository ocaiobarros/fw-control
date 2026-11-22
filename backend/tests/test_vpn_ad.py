"""VPN infra-ad: eventos de login/sessão, vínculo IP-VPN→usuário, CSV, membros LDAP e desconexão restrita à 7506."""
import socket
import threading

import pytest

from fwcontrol import vpn_ad


def _ev(ts, ident, msg):
    return {"ts_us": ts, "ident": ident, "message": msg}


BATCH = [
    _ev(1_000_000, "openvpn-auth-ad", "ip=203.0.113.7 NEGADO user=alex.cristaldo motivo=senha-incorreta-ou-usuario-inexistente data=52e"),
    _ev(2_000_000, "openvpn-auth-ad", "ip=203.0.113.7 NEGADO user=bia motivo=precisa-trocar-senha data=773"),
    _ev(3_000_000, "openvpn-auth-ad", "ip=203.0.113.7 OK user=alex.cristaldo"),
    _ev(3_100_000, "openvpn-session-ad", "CONNECT user=alex.cristaldo real=203.0.113.7:50211 vpn=192.168.51.2"),
    _ev(9_100_000, "openvpn-session-ad", "DISCONNECT user=alex.cristaldo real=203.0.113.7 vpn=192.168.51.2 rx=1000 tx=2000 dur=6"),
    _ev(9_500_000, "openvpn-session-ad", "CONNECT user=bia real=198.51.100.4:1 vpn=192.168.51.2"),
    _ev(9_600_000, "other", "ignored"),
]


def test_events_extraction_and_reasons(tmp_path):
    assert vpn_ad.append_events(str(tmp_path), BATCH) == 6
    evs = vpn_ad.read_events(str(tmp_path))
    fails = [e for e in evs if e["type"] == "AUTH_FAIL"]
    assert fails[0]["reason_text"].endswith("(52e)") and fails[1]["ad_code"] == "773" and "trocar a senha" in fails[1]["reason_text"]
    assert vpn_ad.read_events(str(tmp_path), user="bia")[0]["type"] == "AUTH_FAIL"


def test_sessions_and_ip_to_user_mapping(tmp_path):
    vpn_ad.append_events(str(tmp_path), BATCH)
    sess = vpn_ad.sessions(vpn_ad.read_events(str(tmp_path)))
    closed = next(s for s in sess if s["user"] == "alex.cristaldo")
    assert closed["rx"] == 1000 and closed["duration_s"] == 6 and closed["real_ip"] == "203.0.113.7"
    assert next(s for s in sess if s["user"] == "bia").get("open") is True
    # mesmo IP da VPN reutilizado: o vínculo respeita o intervalo
    assert vpn_ad.who_had_ip(sess, "192.168.51.2", 5_000_000) == "alex.cristaldo"
    assert vpn_ad.who_had_ip(sess, "192.168.51.2", 9_700_000) == "bia"
    assert vpn_ad.who_had_ip(sess, "192.168.51.2", 500_000) is None
    csv = vpn_ad.to_csv(sess)
    assert csv.splitlines()[0].startswith("usuario,ip_publico,ip_vpn") and "alex.cristaldo,203.0.113.7,192.168.51.2" in csv


def test_ldap_members_parse():
    txt = "dn: CN=Alex,OU=U,DC=ad\nsAMAccountName: Alex.Cristaldo\ndisplayName: Alex Cristaldo\nuserAccountControl: 512\nlockoutTime: 0\npwdLastSet: 1340\n\n" \
          "dn: CN=Ex,OU=U,DC=ad\nsAMAccountName: ex\nuserAccountControl: 514\npwdLastSet: 0\n"
    m = vpn_ad.parse_ldap_members(txt)
    assert m[0] == {"user": "alex.cristaldo", "display_name": "Alex Cristaldo", "disabled": False, "locked": False, "must_change_password": False}
    assert m[1]["disabled"] is True and m[1]["must_change_password"] is True


def test_disconnect_only_7506_and_validates_user(monkeypatch):
    assert vpn_ad.MGMT_PORT == 7506          # nunca a infra (7505)
    with pytest.raises(ValueError):
        vpn_ad.disconnect("x; signal SIGTERM")
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(1)
    got = []

    def serve():
        c, _ = srv.accept()
        c.sendall(b">INFO:OpenVPN Management Interface Version 5\r\n")
        got.append(c.makefile().readline().strip())
        c.sendall(b"SUCCESS: common name 'alex.cristaldo' found, 1 client(s) killed\r\n")
        c.close()
    threading.Thread(target=serve, daemon=True).start()
    monkeypatch.setattr(vpn_ad, "MGMT_PORT", srv.getsockname()[1])
    r = vpn_ad.disconnect("alex.cristaldo")
    assert got == ["kill alex.cristaldo"] and r["ok"] is True
