"""Roles and granular permissions."""
PERMISSIONS = {
    "dashboard.read", "network.read", "network.write", "objects.read", "objects.write",
    "policy.read", "policy.write", "policy.apply", "nat.read", "nat.write", "routing.read", "routing.write",
    "vpn.read", "vpn.write", "sessions.read", "intel.read", "security.read", "security.respond",
    "users.read", "users.write", "audit.read", "system.read", "system.write", "config.approve",
    "lab.read", "lab.apply", "capture.start", "compliance.read", "integrations.read", "integrations.write",
}
_ALL = set(PERMISSIONS)
_READ = {p for p in PERMISSIONS if p.endswith(".read")} - {"users.read", "audit.read"}
ROLES = {
    "SUPER_ADMIN": _ALL,
    "NETWORK_ADMIN": _READ | {"network.write", "objects.write", "policy.write", "policy.apply", "nat.write",
                              "routing.write", "lab.apply", "capture.start", "config.approve"},
    "SECURITY_ADMIN": _READ | {"objects.write", "policy.write", "policy.apply", "nat.write", "security.respond",
                               "lab.apply", "capture.start", "config.approve", "audit.read", "integrations.write"},
    "SECURITY_ANALYST": _READ | {"security.respond", "audit.read"},
    "VPN_OPERATOR": {"dashboard.read", "vpn.read", "vpn.write", "sessions.read", "network.read"},
    "HELPDESK": {"dashboard.read", "network.read", "sessions.read", "vpn.read", "policy.read", "routing.read"},
    "AUDITOR": _READ | {"audit.read", "users.read"},
    "READ_ONLY": _READ,
}
MFA_REQUIRED_ROLES = {"SUPER_ADMIN", "NETWORK_ADMIN", "SECURITY_ADMIN"}


def permissions_for(roles):
    out = set()
    for r in roles:
        out |= ROLES.get(r, set())
    return out

LEVEL = {"SUPER_ADMIN": 100, "NETWORK_ADMIN": 80, "SECURITY_ADMIN": 80, "SECURITY_ANALYST": 50, "VPN_OPERATOR": 40,
         "AUDITOR": 40, "HELPDESK": 30, "READ_ONLY": 10}
ORDER = sorted(ROLES, key=lambda r: -LEVEL[r])


def level(roles):
    return max((LEVEL.get(r, 0) for r in roles), default=0)


def can_manage(actor_roles, target_roles) -> bool:
    """v4 §83: only users of strictly LOWER level."""
    return level(actor_roles) > level(target_roles)


def can_grant(actor_roles, new_roles) -> bool:
    """never grant a role at/above own level, nor permissions the actor lacks."""
    mine = permissions_for(actor_roles)
    return all(LEVEL.get(r, 999) < level(actor_roles) for r in new_roles) and permissions_for(new_roles) <= mine
