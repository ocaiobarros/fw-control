"""Production adoption gate. See docs/PRODUCTION-ADOPTION-GATE.md.

Changing this value requires a new, explicitly authorized mission. Nothing in the
code base implements a production write path; this flag exists so every layer
(API, broker, UI) can state the gate explicitly and refuse with a uniform error.
"""
import re

ADOPTION_AUTHORIZED = False
GATE_STATE = "ADOPTION_NOT_AUTHORIZED"
PRODUCT_MODE = "OBSERVE_ONLY"

LAB_NETNS_RE = re.compile(r"^fwc-lab-[a-z0-9-]{1,32}$")


class AdoptionNotAuthorized(PermissionError):
    code = GATE_STATE


def assert_lab_target(netns: str) -> str:
    if not isinstance(netns, str) or not LAB_NETNS_RE.match(netns):
        raise AdoptionNotAuthorized(f"target {netns!r} is not a LAB namespace; {GATE_STATE}")
    return netns
