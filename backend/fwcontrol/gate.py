"""Production adoption gate. See docs/PRODUCTION-ADOPTION-GATE.md.

Changing this value requires a new, explicitly authorized mission. Nothing in the
code base implements a production write path; this flag exists so every layer
(API, broker, UI) can state the gate explicitly and refuse with a uniform error.
"""
import re

ADOPTION_AUTHORIZED = False
GATE_STATE = "ADOPTION_NOT_AUTHORIZED"
PRODUCT_MODE = "OBSERVE_ONLY"

GATES = {"VPN_CLIENT_LIFECYCLE": False, "FIREWALL_POLICY": False, "NAT_POLICY": False, "ROUTING": False,
         "QOS": False, "XDP_PROTECTION": False, "SERVICES_CONTROL": False}

NETWORK_GATES = {g: False for g in ("INTERFACE_MANAGEMENT", "VLAN_MANAGEMENT", "WAN_LINK_MANAGEMENT", "LAN_MANAGEMENT",
                                     "STATIC_ROUTING", "POLICY_ROUTING", "SDWAN_FAILOVER", "SDWAN_LOAD_BALANCE", "QOS",
                                     "BONDING", "BRIDGING", "DHCP_SERVER", "IPV6_RA_DHCPV6")}
# Catálogo canônico (sem duplicatas): QOS aparece uma vez; ROUTING agrupa STATIC/POLICY. phase=FUTURE = fora da fase atual.
GATE_CATALOG = [
    {"name": "FIREWALL_POLICY", "group": "Segurança", "phase": "CURRENT"}, {"name": "NAT_POLICY", "group": "Segurança", "phase": "CURRENT"},
    {"name": "VPN_CLIENT_LIFECYCLE", "group": "VPN", "phase": "CURRENT", "authorized": True,
     "note": "autorizado pelo owner em 2026-11-23: criar/revogar/baixar usuários da VPN por certificado pela web (via mooo-vpn)"},
    {"name": "VPN_AD_SESSION_DISCONNECT", "group": "VPN", "phase": "CURRENT", "authorized": True,
     "note": "ação única autorizada pelo owner (CHG-003): encerrar sessão na VPN com Active Directory (gerência 7506)"},
    {"name": "FIREWALL_MANAGED_RULES", "group": "Segurança", "phase": "CURRENT", "authorized": True,
     "note": "autorizado pelo owner em 2026-12-02: regras do painel (liberar/bloquear/redirecionar) em chains próprias, "
             "com validação, transação atômica e desfazer automático em 120 s sem confirmação"},
    {"name": "ROUTING_LINKS", "group": "Rede", "phase": "CURRENT", "authorized": True,
     "note": "autorizado pelo owner em 2026-12-02: rotas do painel (proto 250), respostas pelo mesmo link e failover entre "
             "dois links; nunca altera a rota do DHCP; desfazer automático em 120 s"},
    {"name": "STATIC_ROUTING", "group": "Rede", "phase": "CURRENT"}, {"name": "POLICY_ROUTING", "group": "Rede", "phase": "CURRENT"},
    {"name": "INTERFACE_MANAGEMENT", "group": "Rede", "phase": "CURRENT"}, {"name": "VLAN_MANAGEMENT", "group": "Rede", "phase": "CURRENT"},
    {"name": "WAN_LINK_MANAGEMENT", "group": "Rede", "phase": "CURRENT"}, {"name": "LAN_MANAGEMENT", "group": "Rede", "phase": "CURRENT"},
    {"name": "DHCP_SERVER", "group": "Rede", "phase": "CURRENT"}, {"name": "SERVICES_CONTROL", "group": "Sistema", "phase": "CURRENT"},
    {"name": "QOS", "group": "Rede", "phase": "FUTURE"}, {"name": "XDP_PROTECTION", "group": "Segurança", "phase": "FUTURE"},
    {"name": "SDWAN_FAILOVER", "group": "Rede", "phase": "FUTURE"}, {"name": "SDWAN_LOAD_BALANCE", "group": "Rede", "phase": "FUTURE"},
    {"name": "BONDING", "group": "Rede", "phase": "FUTURE"}, {"name": "BRIDGING", "group": "Rede", "phase": "FUTURE"},
    {"name": "IPV6_RA_DHCPV6", "group": "Rede", "phase": "FUTURE"},
]


def gate_catalog():
    out = []
    for g in GATE_CATALOG:
        auth = g.get("authorized", GATES.get(g["name"], NETWORK_GATES.get(g["name"], False)))
        out.append({**g, "authorized": bool(auth), "state": "AUTHORIZED" if auth else ("FUTURE" if g["phase"] == "FUTURE" else "NOT_AUTHORIZED")})
    return out


PROBES_TO_THIRD_PARTIES_AUTHORIZED = False   # v4 §10 hard stop: active WAN probes generate third-party traffic

LAB_NETNS_RE = re.compile(r"^fwc-lab-[a-z0-9-]{1,32}\Z")


class AdoptionNotAuthorized(PermissionError):
    code = GATE_STATE


def assert_lab_target(netns: str) -> str:
    if not isinstance(netns, str) or not LAB_NETNS_RE.match(netns):
        raise AdoptionNotAuthorized(f"target {netns!r} is not a LAB namespace; {GATE_STATE}")
    return netns
