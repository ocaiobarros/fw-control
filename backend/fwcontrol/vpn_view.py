"""VPN (OpenVPN) observada: parsers de metadados PÚBLICOS e visão consolidada para a UI.

Fontes (somente leitura, via snapshot-helper): status do servidor, index.txt do easy-rsa, `openssl x509 -noout -text` da CA,
`openssl crl -noout -text`, e a configuração do servidor SANITIZADA (allowlist de diretivas; blocos inline e caminhos de
chave nunca saem daqui). Nenhuma chave privada é lida.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

SAFE_DIRECTIVES = {
    "port", "proto", "dev", "topology", "server", "server-ipv6", "push", "crl-verify", "data-ciphers", "data-ciphers-fallback", "cipher",
    "tls-version-min", "auth", "keepalive", "max-clients", "user", "group", "persist-key", "persist-tun", "status", "status-version",
    "management", "verb", "client-to-client", "duplicate-cn", "ifconfig-pool-persist", "client-config-dir", "explicit-exit-notify",
    "ca", "cert", "dh", "ecdh-curve", "remote-cert-tls", "verify-client-cert", "username-as-common-name", "redirect-gateway",
}
SECRET_DIRECTIVES = {"key", "tls-crypt", "tls-auth", "tls-crypt-v2", "secret", "pkcs12", "askpass", "auth-user-pass"}
MONTHS = {m: i for i, m in enumerate(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], 1)}


def sanitize_server_conf(text: str) -> Dict[str, Any]:
    """Allowlist: só diretivas operacionais; segredos viram apenas 'presente'. Blocos <inline> são descartados."""
    directives: List[Dict[str, str]] = []
    secrets_present: List[str] = []
    inline = False
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith(("#", ";")):
            continue
        if line.startswith("<") and not line.startswith("</"):
            inline = True
            secrets_present.append(line.strip("<>") + " (inline)")
            continue
        if line.startswith("</"):
            inline = False
            continue
        if inline:
            continue
        name, _, value = line.partition(" ")
        if name in SECRET_DIRECTIVES:
            secrets_present.append(name)
        elif name in SAFE_DIRECTIVES:
            directives.append({"name": name, "value": value.strip().strip('"')})
    get = lambda n: [d["value"] for d in directives if d["name"] == n]
    mgmt = (get("management") or [None])[0]
    srv = (get("server") or [None])[0]
    return {
        "directives": directives, "secrets_present": sorted(set(secrets_present)),
        "port": (get("port") or [None])[0], "proto": (get("proto") or [None])[0], "dev": (get("dev") or [None])[0],
        "topology": (get("topology") or [None])[0], "network": _cidr(srv) if srv else None,
        "pushed_routes": [re.sub(r"^route\s+", "", p) for p in get("push") if p.startswith("route")],
        "pushed_dns": [p.split()[-1] for p in get("push") if p.startswith("dhcp-option DNS")],
        "redirect_gateway": any("redirect-gateway" in p for p in get("push")) or bool(get("redirect-gateway")),
        "data_ciphers": ((get("data-ciphers") or [""])[0] or "").split(":") if get("data-ciphers") else [],
        "tls_version_min": (get("tls-version-min") or [None])[0], "max_clients": (get("max-clients") or [None])[0],
        "management": mgmt.split()[0] + ":" + mgmt.split()[1] if mgmt and len(mgmt.split()) >= 2 else None,
        "crl_verify": bool(get("crl-verify")),
    }


def _cidr(server: str) -> Optional[str]:
    try:
        net, mask = server.split()[:2]
        bits = sum(bin(int(x)).count("1") for x in mask.split("."))
        return f"{net}/{bits}"
    except (ValueError, IndexError):
        return None


def _openssl_date(s: str) -> Optional[str]:
    # "Oct  2 12:00:00 2036 GMT"
    m = re.match(r"(\w{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\d{4})", s.strip())
    if not m or m.group(1) not in MONTHS:
        return None
    mo, d, hh, mi, ss, y = MONTHS[m.group(1)], int(m.group(2)), m.group(3), m.group(4), m.group(5), m.group(6)
    return f"{y}-{mo:02d}-{d:02d}T{hh}:{mi}:{ss}Z"


def parse_x509_text(text: str) -> Dict[str, Any]:
    """Metadados públicos de `openssl x509 -noout -text -fingerprint -sha256`. Nunca chave privada (não existe no input)."""
    g = lambda rx: (re.search(rx, text, re.M) or [None, None])[1]
    key_bits = g(r"Public-Key:\s*\((\d+) bit\)")
    curve = g(r"(?:ASN1 OID|NIST CURVE):\s*(\S+)")
    return {
        "subject": (g(r"^\s*Subject:\s*(.+)$") or "").strip() or None,
        "issuer": (g(r"^\s*Issuer:\s*(.+)$") or "").strip() or None,
        "serial": (g(r"Serial Number:\s*\n?\s*([0-9a-fA-F:]+)") or "").strip() or None,
        "not_before": _openssl_date(g(r"Not Before\s*:\s*(.+)$") or ""),
        "not_after": _openssl_date(g(r"Not After\s*:\s*(.+)$") or ""),
        "signature_algorithm": g(r"Signature Algorithm:\s*(\S+)"),
        "public_key_algorithm": g(r"Public Key Algorithm:\s*(\S+)"),
        "key_bits": int(key_bits) if key_bits else None, "curve": curve,
        "is_ca": bool(re.search(r"CA:TRUE", text)),
        "key_usage": (g(r"X509v3 Key Usage:.*\n\s*(.+)$") or "").strip() or None,
        "fingerprint_sha256": g(r"(?:SHA256 Fingerprint|sha256 Fingerprint)=([0-9A-F:]+)"),
    }


def parse_crl_text(text: str) -> Dict[str, Any]:
    revoked = []
    for m in re.finditer(r"Serial Number:\s*([0-9A-Fa-f]+)\s*\n\s*Revocation Date:\s*(.+?)\n(?:\s*CRL entry extensions:\s*\n\s*X509v3 CRL Reason Code:\s*\n\s*(.+?)\n)?", text):
        revoked.append({"serial": m.group(1).upper(), "revoked_at": _openssl_date(m.group(2)), "reason": (m.group(3) or "").strip() or None})
    g = lambda rx: (re.search(rx, text, re.M) or [None, None])[1]
    return {"issuer": (g(r"Issuer:\s*(.+)$") or "").strip() or None, "last_update": _openssl_date(g(r"Last Update:\s*(.+)$") or ""),
            "next_update": _openssl_date(g(r"Next Update:\s*(.+)$") or ""), "crl_number": g(r"X509v3 CRL Number:\s*\n\s*(\S+)"),
            "revoked": revoked}


def _days_left(iso: Optional[str], now: datetime) -> Optional[int]:
    if not iso:
        return None
    try:
        return int((datetime.fromisoformat(iso.replace("Z", "+00:00")) - now).total_seconds() // 86400)
    except ValueError:
        return None


def build(status: Optional[dict], index: Optional[list], ca: Optional[dict], crl: Optional[dict], server: Optional[dict],
          unit_state: Optional[str], now: Optional[datetime] = None, expiring_days: int = 30) -> Dict[str, Any]:
    now = now or datetime.now(timezone.utc)
    sessions = (status or {}).get("clients", []) if status is not None else None
    by_cn: Dict[str, List[dict]] = {}
    for s in sessions or []:
        by_cn.setdefault(s.get("common_name") or "", []).append(s)
    crl_serials = {r["serial"].upper(): r for r in (crl or {}).get("revoked", [])}
    server_cn = None
    certs = []
    for c in index or []:
        dl = _days_left(c.get("expires"), now)
        st = c.get("status")
        if st == "VALID" and dl is not None and dl < 0:
            st = "EXPIRED"
        elif st == "VALID" and dl is not None and dl <= expiring_days:
            st = "EXPIRING"
        serial = (c.get("serial") or "").upper()
        in_crl = serial in crl_serials
        kind = "server" if "servidor" in (c.get("common_name") or "") or "server" in (c.get("common_name") or "") else "client"
        if kind == "server":
            server_cn = c.get("common_name")
        certs.append({**c, "status": st, "days_left": dl, "in_crl": in_crl if crl is not None else None, "usage": kind,
                      "crl_reason": crl_serials.get(serial, {}).get("reason"), "issuer": (ca or {}).get("subject")})
    clients = []
    for c in certs:
        if c["usage"] != "client":
            continue
        ses = by_cn.get(c["common_name"], [])
        if c["status"] == "REVOKED":
            cs = "REVOKED"
        elif c["status"] == "EXPIRED":
            cs = "EXPIRED"
        elif ses:
            cs = "ACTIVE"
        elif c["status"] == "EXPIRING":
            cs = "EXPIRING"
        else:
            cs = "OFFLINE"
        clients.append({"common_name": c["common_name"], "serial": c["serial"], "certificate_status": c["status"], "status": cs,
                        "expires": c["expires"], "days_left": c["days_left"], "revoked_at": c.get("revoked_at"), "sessions": ses,
                        "issued": None, "last_connection": ses[0]["connected_since"] if ses else None})
    revocations = [{"common_name": c["common_name"], "serial": c["serial"], "revoked_at": c.get("revoked_at"),
                    "reason": c.get("crl_reason"), "in_crl": c["in_crl"]} for c in certs if c["status"] == "REVOKED"]
    pki = {
        "ca_days_left": _days_left((ca or {}).get("not_after"), now),
        "crl_days_left": _days_left((crl or {}).get("next_update"), now),
        "valid": sum(1 for c in certs if c["status"] == "VALID"), "expiring": sum(1 for c in certs if c["status"] == "EXPIRING"),
        "expired": sum(1 for c in certs if c["status"] == "EXPIRED"), "revoked": len(revocations),
        "revoked_missing_from_crl": [r["serial"] for r in revocations if r["in_crl"] is False],
    }
    return {"unit_state": unit_state, "server": server, "server_certificate_cn": server_cn, "ca": ca, "crl": crl,
            "sessions": sessions, "clients": clients, "certificates": certs, "revocations": revocations, "pki": pki,
            "expiring_threshold_days": expiring_days}
