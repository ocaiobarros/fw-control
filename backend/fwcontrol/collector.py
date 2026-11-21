"""fw-control-collector: READ-ONLY observer of the production host.

There is intentionally NO code path here that can modify the host: every command must match READ_ONLY_COMMANDS
exactly (argv prefix allowlist); anything else raises. Output goes to the observed/ directory (atomic replace)
and to the bounded journal. Heavy dumps (full nft, conntrack) run on a slow cadence with hard limits.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import time
from typing import List

from . import timeutil
from .journal import Journal

READ_ONLY_COMMANDS = [
    ["nft", "-j", "list", "ruleset"], ["nft", "-s", "list", "ruleset"],
    ["ip", "-j", "-s", "-d", "link", "show"], ["ip", "-j", "address", "show"],
    ["ip", "-j", "route", "show", "table", "all"], ["ip", "-j", "-6", "route", "show", "table", "all"],
    ["ip", "-j", "rule", "show"], ["ip", "-j", "-6", "rule", "show"], ["ip", "-j", "neigh", "show"],
    ["tc", "-j", "-s", "qdisc", "show"], ["conntrack", "-S"], ["conntrack", "-C"],
    ["conntrack", "-L", "-o", "extended"], ["bpftool", "-j", "net", "show"],
    ["systemctl", "is-active"],  # + fixed unit list below
    ["sysctl", "-n"],            # + fixed key list below
]
UNITS = ["inframais-rede.service", "tailscaled.service", "openvpn-server@infra.service", "unbound.service",
         "caddy.service", "fail2ban.service", "nftables.service", "ufw.service"]
SYSCTLS = ["net.ipv4.ip_forward", "net.ipv6.conf.all.forwarding", "net.netfilter.nf_conntrack_max",
           "net.netfilter.nf_conntrack_count", "net.ipv4.conf.all.rp_filter",
           "net.netfilter.nf_conntrack_udp_timeout", "net.netfilter.nf_conntrack_udp_timeout_stream",
           "net.netfilter.nf_conntrack_tcp_timeout_established", "net.netfilter.nf_conntrack_icmp_timeout",
           "net.ipv4.tcp_syncookies", "net.ipv6.conf.all.accept_ra"]
CONNTRACK_MAX_LINES = 20000


def _allowed(argv: List[str]) -> bool:
    for p in READ_ONLY_COMMANDS:
        if argv[:len(p)] == p:
            rest = argv[len(p):]
            if p == ["systemctl", "is-active"]:
                return all(u in UNITS for u in rest)
            if p == ["sysctl", "-n"]:
                return all(k in SYSCTLS for k in rest)
            return not rest
    return False


def ro(argv: List[str], timeout=20) -> str:
    if not _allowed(argv):
        raise PermissionError(f"collector refuses non read-only command: {argv}")
    p = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
    return p.stdout


CT_RE = re.compile(r"^(ipv4|ipv6)\s+\d+\s+(\w+)\s+(\d+)\s+(\d+)\s+(.*)$")


def parse_conntrack(text: str, limit=CONNTRACK_MAX_LINES) -> list:
    out = []
    for i, line in enumerate(text.splitlines()):
        if i >= limit:
            break
        m = CT_RE.match(line.strip())
        if not m:
            continue
        fam, proto, _num, timeout, rest = m.groups()
        state = None
        toks = rest.split()
        if toks and "=" not in toks[0]:
            state = toks[0]
        kv, tuples, cur = [], [], {}
        flags = [t.strip("[]") for t in toks if t.startswith("[")]
        for t in toks:
            if "=" in t:
                k, v = t.split("=", 1)
                if k == "src" and cur:
                    tuples.append(cur)
                    cur = {}
                cur[k] = v
        if cur:
            tuples.append(cur)
        orig = tuples[0] if tuples else {}
        reply = tuples[1] if len(tuples) > 1 else {}
        nat = None
        if reply and orig:
            if reply.get("src") != orig.get("dst") or reply.get("sport") != orig.get("dport"):
                nat = {"type": "DNAT", "to": f"{reply.get('src')}:{reply.get('sport', '')}".rstrip(":")}
            elif reply.get("dst") != orig.get("src") or reply.get("dport") != orig.get("sport"):
                nat = {"type": "SNAT", "to": f"{reply.get('dst')}:{reply.get('dport', '')}".rstrip(":")}
        out.append({"family": fam, "protocol": proto, "timeout": int(timeout),
                    "state": state if proto == "tcp" else None,  # RFC 768: no "connection state" for UDP
                    "flow_state": "ASSURED" if "ASSURED" in flags else "UNREPLIED" if "UNREPLIED" in flags else "SEEN",
                    "src": orig.get("src"), "dst": orig.get("dst"), "sport": orig.get("sport"), "dport": orig.get("dport"),
                    "packets": int(orig.get("packets", 0)) + int(reply.get("packets", 0)),
                    "bytes": int(orig.get("bytes", 0)) + int(reply.get("bytes", 0)),
                    "reply": {k: reply.get(k) for k in ("src", "dst", "sport", "dport")}, "nat": nat,
                    "mark": orig.get("mark") or reply.get("mark")})
    return out


class Collector:
    def __init__(self, observed_dir: str, journal: Journal):
        self.dir, self.j = observed_dir, journal
        os.makedirs(observed_dir, mode=0o750, exist_ok=True)
        self.baseline_hash = None
        self.prev_links = {}
        self.prev_ts = None

    def write(self, name, obj):
        tmp = os.path.join(self.dir, f".{name}.tmp")
        with open(tmp, "w") as f:
            json.dump({"collected_at": timeutil.iso(), "data": obj}, f, default=str)
        os.replace(tmp, os.path.join(self.dir, f"{name}.json"))

    def _json(self, argv, default):
        try:
            out = ro(argv)
            return json.loads(out) if out.strip() else default
        except (subprocess.SubprocessError, json.JSONDecodeError, OSError) as e:
            self.j.append("collector.error", {"cmd": argv[:3], "error": str(e)[:200]})
            return default

    def slow_cycle(self):
        nft = self._json(["nft", "-j", "list", "ruleset"], {"nftables": []})
        self.write("nft", nft)
        stateless = ro(["nft", "-s", "list", "ruleset"])
        h = hashlib.sha256(stateless.encode()).hexdigest()
        meta_path = os.path.join(self.dir, "baseline.json")
        if os.path.exists(meta_path):
            with open(meta_path) as f:
                self.baseline_hash = json.load(f)["data"]["ruleset_sha256"]
        else:
            self.write("baseline", {"ruleset_sha256": h, "note": "first observation; accept a new baseline explicitly"})
            self.baseline_hash = h
        drift = h != self.baseline_hash
        self.write("drift", {"current_sha256": h, "baseline_sha256": self.baseline_hash,
                             "state": "DRIFT_DETECTED" if drift else "IN_SYNC"})
        if drift:
            self.j.append("config.drift", {"current": h, "baseline": self.baseline_hash})
        for name, argv in [("routes4", ["ip", "-j", "route", "show", "table", "all"]),
                           ("routes6", ["ip", "-j", "-6", "route", "show", "table", "all"]),
                           ("rules4", ["ip", "-j", "rule", "show"]), ("rules6", ["ip", "-j", "-6", "rule", "show"]),
                           ("addresses", ["ip", "-j", "address", "show"]), ("neighbors", ["ip", "-j", "neigh", "show"]),
                           ("tc", ["tc", "-j", "-s", "qdisc", "show"]), ("bpf", ["bpftool", "-j", "net", "show"])]:
            self.write(name, self._json(argv, []))
        units = ro(["systemctl", "is-active"] + UNITS).split()
        self.write("services", dict(zip(UNITS, units)))
        vals = ro(["sysctl", "-n"] + SYSCTLS).split("\n")
        self.write("sysctl", dict(zip(SYSCTLS, [v.strip() for v in vals])))
        ct = parse_conntrack(ro(["conntrack", "-L", "-o", "extended"], timeout=30))
        self.write("conntrack", ct)
        self.j.append("conntrack.sample", {"count": len(ct),
                                           "top": _top(ct)})

    def fast_cycle(self):
        links = self._json(["ip", "-j", "-s", "-d", "link", "show"], [])
        now = time.monotonic()
        rates = {}
        for l in links:
            st = l.get("stats64", {})
            name = l.get("ifname")
            cur = (st.get("rx", {}).get("bytes", 0), st.get("tx", {}).get("bytes", 0),
                   st.get("rx", {}).get("packets", 0), st.get("tx", {}).get("packets", 0),
                   st.get("rx", {}).get("dropped", 0), st.get("tx", {}).get("dropped", 0))
            if name in self.prev_links and self.prev_ts:
                dt = max(0.001, now - self.prev_ts)
                p = self.prev_links[name]
                rates[name] = {"rx_bps": max(0, (cur[0] - p[0]) * 8 / dt), "tx_bps": max(0, (cur[1] - p[1]) * 8 / dt),
                               "rx_pps": max(0, (cur[2] - p[2]) / dt), "tx_pps": max(0, (cur[3] - p[3]) / dt),
                               "rx_drops": cur[4] - p[4], "tx_drops": cur[5] - p[5]}
            self.prev_links[name] = cur
        self.prev_ts = now
        self.write("links", links)
        self.write("rates", rates)
        if rates:
            self.j.append("interface.sample", rates)
        stats = ro(["conntrack", "-S"])
        agg = {}
        for line in stats.splitlines():
            for tok in line.split()[1:]:
                if "=" in tok:
                    k, v = tok.split("=", 1)
                    agg[k] = agg.get(k, 0) + int(v)
        try:
            count = int(ro(["conntrack", "-C"]).strip() or 0)
        except ValueError:
            count = None
        self.write("conntrack_stats", {"count": count, **agg})


def _top(ct, n=20):
    agg = {}
    for c in ct:
        k = c["src"]
        a = agg.setdefault(k, {"src": k, "sessions": 0, "bytes": 0})
        a["sessions"] += 1
        a["bytes"] += c["bytes"]
    return sorted(agg.values(), key=lambda x: -x["bytes"])[:n]


def main():
    from .settings import get_settings
    s = get_settings()
    j = Journal(os.path.join(s.state_dir, "journal"))
    c = Collector(s.observed_dir, j)
    once = "--once" in sys.argv
    last_slow = 0.0
    while True:
        t0 = time.monotonic()
        try:
            c.fast_cycle()
            if t0 - last_slow >= 60:
                c.slow_cycle()
                last_slow = t0
            c.write("collector_health", {"state": "PROGRESSING", "journal": j.status()})
        except Exception as e:  # never die silently; record and keep going
            j.append("collector.error", {"error": str(e)[:300]})
            c.write("collector_health", {"state": "ERROR", "error": str(e)[:300]})
        if once:
            break
        time.sleep(max(1.0, 10 - (time.monotonic() - t0)))


if __name__ == "__main__":
    main()
