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
PROBES_TO_THIRD_PARTIES_AUTHORIZED = False   # v4 §10 hard stop: active WAN probes generate third-party traffic

LAB_NETNS_RE = re.compile(r"^fwc-lab-[a-z0-9-]{1,32}\Z")


class AdoptionNotAuthorized(PermissionError):
    code = GATE_STATE


def assert_lab_target(netns: str) -> str:
    if not isinstance(netns, str) or not LAB_NETNS_RE.match(netns):
        raise AdoptionNotAuthorized(f"target {netns!r} is not a LAB namespace; {GATE_STATE}")
    return netns
