"""REQ P3 / UX-VPN 52-72: visão OpenVPN observada (somente metadados públicos; segredos nunca expostos)."""
from datetime import datetime, timezone

from fwcontrol.vpn_view import build, parse_crl_text, parse_x509_text, sanitize_server_conf

CONF = """port 1194
proto udp
dev tun0
server 192.168.50.0 255.255.255.0
push "route 172.16.0.0 255.255.254.0"
push "dhcp-option DNS 172.16.0.1"
key /etc/openvpn/infra-pki/private/vpn-servidor.key
tls-crypt /etc/openvpn/server/infra-tc.key
data-ciphers AES-256-GCM:CHACHA20-POLY1305
management 127.0.0.1 7505
crl-verify /etc/openvpn/server/infra-crl.pem
<tls-crypt>
-----BEGIN OpenVPN Static key V1-----
deadbeef
-----END OpenVPN Static key V1-----
</tls-crypt>
"""
X509 = """Certificate:
        Serial Number:
            4a:bc:01
        Signature Algorithm: ecdsa-with-SHA256
        Issuer: CN = Test-CA
        Validity
            Not Before: Oct  5 00:04:06 2026 GMT
            Not After : Oct  2 00:04:06 2036 GMT
        Subject: CN = Test-CA
        Subject Public Key Info:
            Public Key Algorithm: id-ecPublicKey
                Public-Key: (256 bit)
                ASN1 OID: prime256v1
            X509v3 Basic Constraints: critical
                CA:TRUE
sha256 Fingerprint=AA:BB:CC
"""
CRL = """Certificate Revocation List (CRL):
        Issuer: CN = Test-CA
        Last Update: Oct  5 00:50:23 2026 GMT
        Next Update: Oct  2 00:50:23 2036 GMT
Revoked Certificates:
    Serial Number: 19E2ACA384F26E8C95E3C83FBA0487BD
        Revocation Date: Oct  5 00:50:23 2026 GMT
"""
NOW = datetime(2026, 11, 21, tzinfo=timezone.utc)


def test_sanitizer_never_leaks_secrets():
    s = sanitize_server_conf(CONF)
    flat = repr(s)
    assert "deadbeef" not in flat and ".key" not in flat and "BEGIN" not in flat
    assert set(s["secrets_present"]) >= {"key", "tls-crypt", "tls-crypt (inline)"}
    assert s["network"] == "192.168.50.0/24" and s["port"] == "1194" and s["proto"] == "udp" and s["dev"] == "tun0"
    assert s["pushed_dns"] == ["172.16.0.1"] and s["management"] == "127.0.0.1:7505" and s["crl_verify"] is True


def test_x509_and_crl_parsers():
    ca = parse_x509_text(X509)
    assert ca["subject"] == "CN = Test-CA" and ca["is_ca"] and ca["curve"] == "prime256v1" and ca["not_after"] == "2036-10-02T00:04:06Z"
    crl = parse_crl_text(CRL)
    assert crl["next_update"] == "2036-10-02T00:50:23Z" and crl["revoked"][0]["serial"] == "19E2ACA384F26E8C95E3C83FBA0487BD"


def test_client_status_derivation():
    idx = [
        {"status": "VALID", "expires": "2036-01-01T00:00:00Z", "revoked_at": None, "serial": "01", "common_name": "vpn-servidor-x"},
        {"status": "VALID", "expires": "2036-01-01T00:00:00Z", "revoked_at": None, "serial": "02", "common_name": "InfraMais-ana"},
        {"status": "VALID", "expires": "2036-01-01T00:00:00Z", "revoked_at": None, "serial": "03", "common_name": "InfraMais-bob"},
        {"status": "VALID", "expires": "2026-12-01T00:00:00Z", "revoked_at": None, "serial": "04", "common_name": "InfraMais-cid"},
        {"status": "VALID", "expires": "2026-11-01T00:00:00Z", "revoked_at": None, "serial": "05", "common_name": "InfraMais-dan"},
        {"status": "REVOKED", "expires": "2036-01-01T00:00:00Z", "revoked_at": "2026-10-05T00:50:23Z", "serial": "19E2ACA384F26E8C95E3C83FBA0487BD", "common_name": "InfraMais-eve"},
    ]
    status = {"clients": [{"common_name": "InfraMais-ana", "connected_since": "2026-11-21 10:00:00", "real_address": "198.51.100.7:5000", "virtual_address": "192.168.50.2"}]}
    v = build(status, idx, parse_x509_text(X509), parse_crl_text(CRL), sanitize_server_conf(CONF), "active", now=NOW)
    st = {c["common_name"]: c["status"] for c in v["clients"]}
    assert st == {"InfraMais-ana": "ACTIVE", "InfraMais-bob": "OFFLINE", "InfraMais-cid": "EXPIRING", "InfraMais-dan": "EXPIRED", "InfraMais-eve": "REVOKED"}
    assert v["server_certificate_cn"] == "vpn-servidor-x"
    assert v["revocations"][0]["in_crl"] is True and v["pki"]["revoked_missing_from_crl"] == []
    assert v["pki"]["expiring"] == 1 and v["pki"]["expired"] == 1


def test_missing_sources_are_unknown_not_empty():
    v = build(None, None, None, None, None, None, now=NOW)
    assert v["sessions"] is None and v["ca"] is None and v["crl"] is None and v["pki"]["ca_days_left"] is None
