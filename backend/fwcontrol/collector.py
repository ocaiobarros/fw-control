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
import sys
import time
from typing import List

from . import timeutil
from .accounting import accounting_state, aggregate
from .journal import Journal

# The collector holds NO privileges: every read goes through fw-control-snapshot-helper (enumerated ops).
# FWC_COLLECTOR_DIRECT=1 (dev/test as root only) executes the same enumerated argv locally.
from .snapshot_helper import DYNAMIC_OPS, OPS, client, run_op

CONNTRACK_MAX_LINES = 20000
UNITS = OPS["units"][2:]
SYSCTLS = OPS["sysctl"][1:]


def parse_sysctl(text: str) -> dict:
    """`sysctl k1 k2 ...` prints `key = value`; keyed parsing so a missing key never shifts the others."""
    out = {}
    for line in text.splitlines():
        if " = " in line:
            k, v = line.split(" = ", 1)
            if k.strip() in SYSCTLS:
                out[k.strip()] = v.strip()
    return out


def read_link_speeds(base: str = "/sys/class/net") -> dict:
    """Velocidade/duplex negociados, direto do sysfs (sem privilégio, sem ethtool). Só interfaces físicas (com device/)
    têm valor confiável; -1 = sem link/desconhecido; virtuais (tun/tailscale) reportam valor nominal → não usado."""
    out = {}
    try:
        names = os.listdir(base)
    except OSError:
        return out
    for n in names:
        d = os.path.join(base, n)
        def rd(f):
            try:
                with open(os.path.join(d, f)) as fh:
                    return fh.read().strip()
            except OSError:
                return None
        sp = rd("speed")
        try:
            sp = int(sp) if sp is not None else None
        except ValueError:
            sp = None
        out[n] = {"speed": sp, "duplex": rd("duplex"), "physical": os.path.exists(os.path.join(d, "device"))}
    return out


def ro_op(op: str) -> str:
    if op not in OPS and op not in DYNAMIC_OPS:
        raise PermissionError(f"collector refuses unknown op {op}")
    res = run_op(op) if os.environ.get("FWC_COLLECTOR_DIRECT") == "1" else client(op)
    if not res.get("ok"):
        raise RuntimeError(f"snapshot op {op} failed: {res.get('error') or res.get('rc')}")
    return res["stdout"]


def _sum_counter(orig: dict, reply: dict, key: str):
    if key not in orig and key not in reply:
        return None
    return int(orig.get(key, 0)) + int(reply.get(key, 0))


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
                    # packets/bytes only exist with nf_conntrack_acct=1; absent -> None (NOT AVAILABLE), never 0
                    "packets": _sum_counter(orig, reply, "packets"),
                    "bytes": _sum_counter(orig, reply, "bytes"),
                    "reply": {k: reply.get(k) for k in ("src", "dst", "sport", "dport")}, "nat": nat,
                    "mark": orig.get("mark") or reply.get("mark")})
    return out


class Collector:
    def __init__(self, observed_dir: str, journal: Journal):
        self.dir, self.j = observed_dir, journal
        os.makedirs(observed_dir, mode=0o750, exist_ok=True)
        self.baseline_hash = None
        self.tracker = None
        self.rtracker = None
        self.hostlog = None
        self.ad_cycle = 0
        self.prev_links = {}
        self.prev_ts = None

    def _rule_hits(self, nft):
        """Contadores por rule_id ao longo do tempo → último hit (aprox.) e UNUSED com base temporal."""
        from . import rule_hits
        from .importer import parse
        from .rules_view import build
        try:
            rules = build(parse(nft))["rules"]
            p = os.path.join(self.dir, "rule_hits.json")
            prev = {}
            if os.path.exists(p):
                with open(p) as f:
                    prev = json.load(f)["data"].get("rules", {})
            st = rule_hits.update(prev, {r["id"]: r["packets"] for r in rules if r["counter_present"]}, time.time())
            self.write("rule_hits", {"rules": st, "unused_min_s": rule_hits.UNUSED_MIN_S})
        except (OSError, ValueError, KeyError, TypeError) as e:
            self.j.append("collector.error", {"op": "rule_hits", "error": str(e)[:200]})

    def _save_version(self, scope: str, tracker, text: str):
        from .versions import VersionStore
        try:
            vs = VersionStore(self.dir, scope)
            if not vs.index() and tracker.baseline_text and tracker.baseline_hash != hashlib.sha256(text.encode()).hexdigest():
                vs.save(tracker.baseline_text, "0000-00-00T00:00:00Z", note="baseline aceita (anterior ao histórico de versões)")
            vs.save(text, timeutil.iso(), protect=tracker.baseline_hash)
        except OSError as e:
            self.j.append("collector.error", {"op": f"versions.{scope}", "error": str(e)[:200]})

    def _apply_baseline_request(self, tracker, scope: str):
        """Pedido de 'aceitar nova baseline' deixado pela API (arquivo em observed/requests). Aplicado aqui porque o
        coletor é o dono do estado do drift. Resultado gravado para a API/UI; o pedido é sempre consumido."""
        rp = os.path.join(self.dir, "requests", f"baseline_accept_{scope}.json")
        if not os.path.exists(rp):
            return
        try:
            with open(rp) as f:
                req = json.load(f)
            res = tracker.accept(str(req.get("expected_hash")), str(req.get("by"))[:64], str(req.get("reason"))[:200], timeutil.iso())
        except (OSError, ValueError) as e:
            res, req = {"ok": False, "error": f"pedido inválido: {e}"[:200]}, {}
        finally:
            try:
                os.remove(rp)
            except OSError:
                pass
        res = {**res, "scope": scope, "request_id": req.get("id"), "by": req.get("by"), "applied_at": timeutil.iso()}
        self.write(f"baseline_accept_result_{scope}", res)
        self.j.append("config.baseline.accepted" if res.get("ok") else "config.baseline.rejected", res)

    def _drift(self, stateless: str):
        """Drift deduplicado com diff e atribuição (fwcontrol.drift). Publica evento só em mudança real."""
        from .drift import DriftTracker
        path = os.path.join(self.dir, "drift_state.json")
        if self.tracker is None:
            st = None
            if os.path.exists(path):
                with open(path) as f:
                    st = json.load(f)["data"]
            else:   # migração: baseline antigo (só hash)
                bp = os.path.join(self.dir, "baseline.json")
                if os.path.exists(bp):
                    with open(bp) as f:
                        st = {"baseline_hash": json.load(f)["data"]["ruleset_sha256"]}
            self.tracker = DriftTracker(st)
        services = {}
        sp = os.path.join(self.dir, "services.json")
        if os.path.exists(sp):
            with open(sp) as f:
                services = json.load(f)["data"]
        for ev in self.tracker.observe(stateless, timeutil.iso(), services):
            self.j.append(ev["kind"], ev["data"])
        self._apply_baseline_request(self.tracker, "ruleset")
        self._save_version("ruleset", self.tracker, stateless)
        h = hashlib.sha256(stateless.encode()).hexdigest()
        self.write("drift_state", self.tracker.to_state())
        self.write("drift", {**self.tracker.state_summary(h), "current_sha256": h})

    def _route_drift(self):
        from .drift import DriftTracker, routes_text
        path = os.path.join(self.dir, "drift_routes_state.json")
        if self.rtracker is None:
            st = None
            if os.path.exists(path):
                with open(path) as f:
                    st = json.load(f)["data"]
            self.rtracker = DriftTracker(st, scope="routing")
        with open(os.path.join(self.dir, "routes4.json")) as f:
            text = routes_text(json.load(f)["data"])
        services = {}
        sp = os.path.join(self.dir, "services.json")
        if os.path.exists(sp):
            with open(sp) as f:
                services = json.load(f)["data"]
        for ev in self.rtracker.observe(text, timeutil.iso(), services):
            self.j.append(ev["kind"], ev["data"])
        self._apply_baseline_request(self.rtracker, "routing")
        self._save_version("routing", self.rtracker, text)
        self.write("drift_routes_state", self.rtracker.to_state())

    def write(self, name, obj):
        tmp = os.path.join(self.dir, f".{name}.tmp")
        with open(tmp, "w") as f:
            json.dump({"collected_at": timeutil.iso(), "data": obj}, f, default=str)
        os.replace(tmp, os.path.join(self.dir, f"{name}.json"))

    def _json(self, op, default):
        try:
            out = ro_op(op)
            return json.loads(out) if out.strip() else default
        except (RuntimeError, json.JSONDecodeError, OSError) as e:
            self.j.append("collector.error", {"op": op, "error": str(e)[:200]})
            return default

    def slow_cycle(self):
        nft = self._json("nft.ruleset.json", {"nftables": []})
        self.write("nft", nft)
        self._rule_hits(nft)
        stateless = ro_op("nft.ruleset.stateless")
        self._drift(stateless)
        for name, op in [("routes4", "route4"), ("routes6", "route6"), ("rules4", "rule4"), ("rules6", "rule6"),
                         ("addresses", "addr"), ("neighbors", "neigh"), ("tc", "tc.qdisc"), ("tc_perif", "tc.perif"), ("bpf", "bpf.net")]:
            self.write(name, self._json(op, []))
        self._route_drift()
        self.write("link_speed", read_link_speeds())
        if time.monotonic() - getattr(self, "_last_ovpn_hist", -1e9) >= 600:   # histórico da VPN: journald 90 d, a cada 10 min
            self._last_ovpn_hist = time.monotonic()
            try:
                from .vpn_cert_log import parse_events
                self.write("vpn_cert_history", parse_events(ro_op("journal.openvpn.history")))
            except (RuntimeError, OSError) as e:
                self.j.append("collector.error", {"op": "journal.openvpn.history", "error": str(e)[:200]})
        if time.monotonic() - getattr(self, "_last_audit", -1e9) >= 300:     # auditd: leitura limitada a cada 5 min
            self._last_audit = time.monotonic()
            self.write("nf_writers", self._json("audit.netfilter", {}))
        try:
            rows = []
            for l in ro_op("ssh.sessions").splitlines():   # only addresses: no users, keys or commands
                f = l.split()
                if len(f) >= 4:
                    rows.append({"local": f[2], "peer": f[3]})
            self.write("ssh_sessions", rows)
        except (RuntimeError, OSError) as e:
            self.j.append("collector.error", {"op": "ssh.sessions", "error": str(e)[:200]})
        try:
            self.write("openvpn_status", parse_openvpn_status(ro_op("openvpn.status")))
            self.write("openvpn_index", parse_easyrsa_index(ro_op("openvpn.index")))
            from .vpn_view import parse_crl_text, parse_x509_text, sanitize_server_conf
            self.write("openvpn_server", sanitize_server_conf(ro_op("openvpn.conf")))   # texto bruto nunca é gravado
            self.write("openvpn_ca", parse_x509_text(ro_op("openvpn.ca")))
            self.write("openvpn_crl", parse_crl_text(ro_op("openvpn.crl")))
        except (RuntimeError, OSError) as e:
            self.j.append("collector.error", {"op": "openvpn", "error": str(e)[:200]})
        try:   # servidores DHCP/DNS em execução: /proc é legível sem privilégio (comm, cmdline, cgroup -> unit/scope)
            self.write("net_daemons", discover_daemons())
        except OSError as e:
            self.j.append("collector.error", {"op": "net.daemons", "error": str(e)[:200]})
        try:   # escutas UDP (DHCP/DNS) e script legado de failover: só leitura, sem executar nada
            from .network_view import parse_link_watch, parse_listeners
            self.write("listeners_udp", parse_listeners(ro_op("listeners.udp")))
            lw_path = "/usr/local/sbin/link-watch-inframais.sh"
            lw_text = open(lw_path, encoding="utf-8", errors="replace").read(65536) if os.path.exists(lw_path) else None
            refs = []
            for cf in ["/etc/crontab"] + [os.path.join("/etc/cron.d", x) for x in (os.listdir("/etc/cron.d") if os.path.isdir("/etc/cron.d") else [])]:
                try:
                    if "link-watch" in open(cf, errors="replace").read(65536):
                        refs.append(cf)
                except OSError:
                    pass
            self.write("link_watch", {**parse_link_watch(lw_text), "cron_refs": refs})
        except (RuntimeError, OSError) as e:
            self.j.append("collector.error", {"op": "network.extra", "error": str(e)[:200]})
        try:
            from .hostlog import HostLogRing, parse_journal_json
            if self.hostlog is None:
                self.hostlog = HostLogRing(self.dir)
            self.hostlog.ingest(parse_journal_json(ro_op("journal.recent")))
            from .vpn_ad import append_events
            append_events(self.dir, self.hostlog.last_new)
        except (RuntimeError, OSError) as e:
            self.j.append("collector.error", {"op": "journal.recent", "error": str(e)[:200]})
        try:   # VPN infra-ad (login AD): status, config sanitizada e membros (conta de serviço read-only, a cada 10 ciclos)
            from .vpn_view import sanitize_server_conf
            self.write("openvpn_ad_status", parse_openvpn_status(ro_op("openvpn.ad.status")))
            self.write("openvpn_ad_server", sanitize_server_conf(ro_op("openvpn.ad.conf")))
            self.ad_cycle = (self.ad_cycle + 1) % 10
            if self.ad_cycle == 1:
                from .ldap_helper import client as ldap_client
                try:   # estado REAL vindo do helper LDAP (root, vê o arquivo de credencial); nunca contém a senha
                    r = ldap_client({"op": "status"})
                    self.write("vpn_ad_members", {k: r.get(k) for k in ("state", "items", "ad_code", "ad_reason", "ms", "credential_present", "credential_set_at")})
                except (OSError, ValueError) as e:
                    self.write("vpn_ad_members", {"state": "LDAP_HELPER_UNAVAILABLE", "items": [], "error": type(e).__name__})
        except (RuntimeError, OSError) as e:
            self.j.append("collector.error", {"op": "openvpn.ad", "error": str(e)[:200]})
        units = ro_op("units").split()
        self.write("services", dict(zip(UNITS, units)))
        sysctl = parse_sysctl(ro_op("sysctl"))
        self.write("sysctl", sysctl)
        ct = parse_conntrack(ro_op("conntrack.list"))
        self.write("conntrack", ct)
        acct = accounting_state(sysctl, ct)
        self.write("accounting", acct)
        self.j.append("conntrack.sample", {"count": len(ct), "bytes_available": acct["bytes_available"],
                                           "top": _top(ct)})

    def fast_cycle(self):
        links = self._json("link.stats", [])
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
        stats = ro_op("conntrack.stats")
        agg = {}
        for line in stats.splitlines():
            for tok in line.split()[1:]:
                if "=" in tok:
                    k, v = tok.split("=", 1)
                    agg[k] = agg.get(k, 0) + int(v)
        try:
            count = int(ro_op("conntrack.count").strip() or 0)
        except ValueError:
            count = None
        self.write("conntrack_stats", {"count": count, **agg})


NET_DAEMONS = {"dhcpd": "DHCP", "dnsmasq": "DHCP/DNS", "kea-dhcp4": "DHCP", "udhcpd": "DHCP", "unbound": "DNS", "named": "DNS",
               "systemd-resolve": "DNS (stub local)", "radvd": "IPv6 RA"}


def discover_daemons(proc="/proc") -> list:
    """Descobre servidores de rede por /proc (sem privilégio): nome, papel, cmdline resumida e unit/scope systemd."""
    out = []
    for pid in os.listdir(proc):
        if not pid.isdigit():
            continue
        try:
            with open(f"{proc}/{pid}/comm") as f:
                comm = f.read().strip()
            if comm not in NET_DAEMONS:
                continue
            with open(f"{proc}/{pid}/cmdline", "rb") as f:
                cmd = f.read().replace(b"\0", b" ").decode(errors="replace").strip()[:300]
            with open(f"{proc}/{pid}/cgroup") as f:
                cg = f.read().strip().rsplit("/", 1)[-1]
        except OSError:
            continue
        unit = cg if cg.endswith((".service", ".scope")) else None
        out.append({"pid": int(pid), "name": comm, "role": NET_DAEMONS[comm], "cmdline": cmd, "unit": unit,
                    "outside_service": bool(unit and unit.endswith(".scope") and unit.startswith("session-"))})
    return sorted(out, key=lambda d: (d["role"], d["name"]))


def parse_openvpn_status(text: str) -> dict:
    """status-version 2. Keeps only session metadata (no keys exist in this file)."""
    clients, routes = [], []
    hdr = {}
    for line in text.splitlines():
        f = line.split(",")
        if f[0] == "HEADER" and len(f) > 2:
            hdr[f[1]] = f[2:]
        elif f[0] == "CLIENT_LIST" and "CLIENT_LIST" in hdr:
            row = dict(zip(hdr["CLIENT_LIST"], f[1:]))
            clients.append({"common_name": row.get("Common Name"), "real_address": row.get("Real Address"),
                            "virtual_address": row.get("Virtual Address"), "bytes_received": int(row.get("Bytes Received") or 0),
                            "bytes_sent": int(row.get("Bytes Sent") or 0), "connected_since": row.get("Connected Since"),
                            "cipher": row.get("Data Channel Cipher")})
        elif f[0] == "ROUTING_TABLE" and "ROUTING_TABLE" in hdr:
            row = dict(zip(hdr["ROUTING_TABLE"], f[1:]))
            routes.append({"virtual_address": row.get("Virtual Address"), "common_name": row.get("Common Name")})
    return {"clients": clients, "routes": routes}


def parse_easyrsa_index(text: str) -> list:
    """OpenSSL CA index: status, expiry, revocation, serial, file, subject. Public metadata only."""
    out = []
    for line in text.splitlines():
        f = line.split("\t")
        if len(f) < 6:
            continue
        cn = re.search(r"CN=([^/]+)", f[5])
        out.append({"status": {"V": "VALID", "R": "REVOKED", "E": "EXPIRED"}.get(f[0], f[0]),
                    "expires": _asn1(f[1]), "revoked_at": _asn1(f[2].split(",")[0]) if f[2] else None,
                    "revocation_reason": f[2].split(",")[1] if f[2] and "," in f[2] else None,
                    "serial": f[3], "common_name": cn.group(1) if cn else f[5]})
    return out


def _asn1(s):
    s = s.strip()
    if not s:
        return None
    y = int(s[:2]) if len(s) == 13 else None
    full = (("20" if y < 50 else "19") + s) if y is not None else s
    return f"{full[0:4]}-{full[4:6]}-{full[6:8]}T{full[8:10]}:{full[10:12]}:{full[12:14]}Z"


def _top(ct, n=20):
    rows = aggregate(ct, lambda c: c["src"], n)
    return [{"src": r["key"], "sessions": r["sessions"], "bytes": r["bytes"]} for r in rows]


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
