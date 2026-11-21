"""Kernel-module guard (Prompt v4 §6, INC-001).

Even `nft -c` inside a throwaway netns makes the kernel autoload expression modules. Before ANY nft operation in a
namespace we compute the modules a ruleset needs and refuse when one is not already loaded. Conservative mapping:
unknown keywords are reported so the caller can decide (never assume a module is "neutral")."""
from __future__ import annotations

import os
import re
from typing import List, Set, Tuple

# keyword regex -> required module(s) on Ubuntu 6.8 (built-ins such as meta/payload/cmp/counter/immediate/
# lookup/bitwise/byteorder/range/dynset/exthdr/rt/ct-state are part of nf_tables core or already loaded)
KEYWORD_MODULES = [
    (r"\breject\b", ["nft_reject", "nft_reject_inet", "nf_reject_ipv4", "nf_reject_ipv6"]),
    (r"\blimit rate\b", ["nft_limit"]),
    (r"\blog\b", ["nft_log", "nf_log_syslog"]),
    (r"\bmasquerade\b", ["nft_masq", "nft_chain_nat"]),
    (r"\bredirect\b", ["nft_redir", "nft_chain_nat"]),
    (r"\b(snat|dnat)\b", ["nft_nat", "nft_chain_nat"]),
    (r"\btype nat\b", ["nft_chain_nat"]),
    (r"\bct (state|status|mark)\b", ["nft_ct"]),
    (r"\bfib\b", ["nft_fib", "nft_fib_inet"]),
    (r"\bquota\b", ["nft_quota"]),
    (r"\bnumgen\b", ["nft_numgen"]),
    (r"\bmeta (hour|day|time)\b", []),          # builtin nft_meta in 6.8
    (r"\bqueue\b", ["nft_queue"]),
    (r"\bflowtable\b", ["nf_flow_table", "nft_flow_offload"]),
    (r"\bsynproxy\b", ["nft_synproxy"]),
    (r"\bosf\b", ["nft_osf"]),
    (r"\btproxy\b", ["nft_tproxy"]),
    (r"\bdup\b", ["nft_dup_ipv4", "nft_dup_ipv6"]),
    (r"\bfwd\b", ["nft_fwd_netdev"]),
    (r"\bxt\b|# OPAQUE", ["nft_compat"]),
    (r"\bct (helper|expectation|timeout)\b", ["nft_ct"]),
]
LINK_MODULES = {"veth": ["veth"], "dummy": ["dummy"], "bridge": ["bridge", "stp", "llc"], "vlan": ["8021q"],
                "ifb": ["ifb"], "netns": []}
NEVER_AUTOLOAD = {"br_netfilter"}


def loaded(name: str) -> bool:
    return os.path.isdir(f"/sys/module/{name}")


def required_for_ruleset(text: str) -> Set[str]:
    req = set()
    body = "\n".join(l for l in text.splitlines() if not l.lstrip().startswith("#") or "# OPAQUE" in l)
    for rx, mods in KEYWORD_MODULES:
        if re.search(rx, body):
            req.update(mods)
    return req


def check_ruleset(text: str) -> Tuple[bool, List[str]]:
    missing = sorted(m for m in required_for_ruleset(text) if not loaded(m))
    return (not missing, missing)


def check_links(kinds: List[str]) -> Tuple[bool, List[str]]:
    missing = sorted({m for k in kinds for m in LINK_MODULES.get(k, [k]) if not loaded(m)})
    return (not missing, missing)


class ModuleRequired(RuntimeError):
    code = "HARD_STOP_MODULE_REQUIRED"

    def __init__(self, missing):
        super().__init__(f"HARD_STOP_MODULE_REQUIRED: {', '.join(missing)} (would be autoloaded; owner authorization needed)")
        self.missing = missing
