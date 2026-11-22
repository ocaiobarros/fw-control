"""REQ C-01..C-04 / F-01..F-02: vereditos com input → evidência → status esperado; catálogo de gates sem duplicatas."""
from fwcontrol import gate
from fwcontrol.compliance import rule_fw03, rule_nat_udp, rule_vpn_ovpn


def test_rfc4787_req5_udp_timeout_30s_is_potential_deviation():
    st, det, imp = rule_nat_udp(30, 120)
    assert st == "POTENTIAL_DEVIATION" and "udp_timeout=30s" in det and "120" in det and imp
    assert rule_nat_udp(180, 180)[0] == "PASS_OBSERVED"
    assert rule_nat_udp(0, 0)[0] == "NOT_OBSERVED"


def test_fw03_no_pass_without_block():
    assert rule_fw03("DROP (mooo_emerg/emerg_fwd)") == "PASS_OBSERVED"
    assert rule_fw03("ACCEPT") == "NOT_APPLICABLE"


def test_ovpn_derived_from_observed_config():
    good = {"data_ciphers": ["AES-256-GCM", "CHACHA20-POLY1305"], "tls_version_min": "1.2", "crl_verify": True, "secrets_present": ["key", "tls-crypt"]}
    assert rule_vpn_ovpn(good)[0] == "PASS_OBSERVED"
    assert rule_vpn_ovpn({**good, "data_ciphers": ["AES-256-CBC"]})[0] == "POTENTIAL_DEVIATION"
    assert rule_vpn_ovpn({**good, "crl_verify": False})[0] == "POTENTIAL_DEVIATION"
    assert rule_vpn_ovpn(None)[0] == "NOT_OBSERVED"


def test_gate_catalog_unique_and_future_marked():
    names = [g["name"] for g in gate.gate_catalog()]
    assert len(names) == len(set(names)) and names.count("QOS") == 1
    cat = {g["name"]: g for g in gate.gate_catalog()}
    assert cat["SDWAN_FAILOVER"]["state"] == "FUTURE" and cat["FIREWALL_POLICY"]["state"] == "NOT_AUTHORIZED"
    assert cat["VPN_AD_SESSION_DISCONNECT"]["state"] == "AUTHORIZED"
