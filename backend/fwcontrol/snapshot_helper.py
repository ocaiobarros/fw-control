"""fw-control-snapshot-helper — the ONLY component holding CAP_NET_ADMIN.

* AF_UNIX only (systemd socket activation, fd 3), never TCP.
* Peer validated with SO_PEERCRED against an allowed UID set.
* Request: one JSON line {"op": "<name>"}. Ops are an enumerated table of fixed argv — no arguments are accepted,
  no shell, no paths, no writes. Output size is bounded.
"""
from __future__ import annotations

import json
import os
import pwd
import socket
import struct
import subprocess
import sys

OPS = {
    "nft.ruleset.json": ["nft", "-j", "list", "ruleset"],
    "nft.ruleset.stateless": ["nft", "-s", "list", "ruleset"],
    "link.stats": ["ip", "-j", "-s", "-d", "link", "show"],
    "addr": ["ip", "-j", "address", "show"],
    "route4": ["ip", "-j", "route", "show", "table", "all"],
    "route6": ["ip", "-j", "-6", "route", "show", "table", "all"],
    "rule4": ["ip", "-j", "rule", "show"],
    "rule6": ["ip", "-j", "-6", "rule", "show"],
    "neigh": ["ip", "-j", "neigh", "show"],
    "tc.qdisc": ["tc", "-j", "-s", "qdisc", "show"],
    "conntrack.stats": ["conntrack", "-S"],
    "conntrack.count": ["conntrack", "-C"],
    "conntrack.list": ["conntrack", "-L", "-o", "extended"],
    "bpf.net": ["bpftool", "-j", "net", "show"],
    "units": ["systemctl", "is-active", "inframais-rede.service", "tailscaled.service", "openvpn-server@infra.service",
              "unbound.service", "caddy.service", "fail2ban.service", "nftables.service", "ufw.service",
              "link-watch-inframais.service", "openvpn-server@infra-ad.service"],
    "sysctl": ["sysctl", "net.ipv4.ip_forward", "net.ipv6.conf.all.forwarding", "net.netfilter.nf_conntrack_max",
               "net.netfilter.nf_conntrack_count", "net.ipv4.conf.all.rp_filter",
               "net.netfilter.nf_conntrack_udp_timeout", "net.netfilter.nf_conntrack_udp_timeout_stream",
               "net.netfilter.nf_conntrack_tcp_timeout_established", "net.netfilter.nf_conntrack_icmp_timeout",
               "net.ipv4.tcp_syncookies", "net.ipv6.conf.all.accept_ra",
               "net.netfilter.nf_conntrack_acct"],
    "openvpn.status": ["cat", "/run/openvpn-server/status-infra.log"],
    "openvpn.index": ["cat", "/etc/openvpn/infra-pki/index.txt"],
    # metadados PÚBLICOS (sempre -noout; nunca chave privada). Config do servidor é sanitizada no coletor (allowlist).
    "openvpn.conf": ["cat", "/etc/openvpn/server/infra.conf"],
    "listeners.udp": ["ss", "-Hlun"],
    "openvpn.ad.status": ["cat", "/run/openvpn-server/status-infra-ad.log"],
    "openvpn.ad.conf": ["cat", "/etc/openvpn/server/infra-ad.conf"],
    # LDAP/AD: NÃO aqui (este helper não tem rede). Ver fwcontrol.ldap_helper (serviço separado, TCP só para o DC).
    # janela curta e fixa do journald (sem follow, sem cursor externo): o coletor guarda num ring limitado
    "journal.recent": ["journalctl", "--no-pager", "-o", "json", "--output-fields=MESSAGE,PRIORITY,_SYSTEMD_UNIT,SYSLOG_IDENTIFIER,_BOOT_ID,_PID",
                       "-n", "2000", "--since", "-3min"],
    # histórico de conexões da VPN por certificado: só linhas de conexão/desconexão/rejeição (-g), 90 dias, limitado
    "journal.openvpn.history": ["journalctl", "--no-pager", "-u", "openvpn-server@infra.service", "--since", "-90d", "-o", "json",
                                "--output-fields=MESSAGE", "-n", "50000", "-g",
                                "Peer Connection Initiated|Inactivity timeout|client-instance exiting|remote-exit|connection-reset|"
                                "is revoked|VERIFY ERROR|pool returned|SIGTERM"],
    "openvpn.ca": ["openssl", "x509", "-in", "/etc/openvpn/infra-pki/ca.crt", "-noout", "-text", "-fingerprint", "-sha256"],
    "openvpn.crl": ["openssl", "crl", "-in", "/etc/openvpn/server/infra-crl.pem", "-noout", "-text"],
    "modules": ["cat", "/proc/modules"],
    "ssh.sessions": ["ss", "-Htn", "state", "established", "( sport = :22 )"],
}
MAX_OUT = 12 << 20      # bytes kept per op (helper/collector MemoryMax=128M)
MAX_LINES = {"conntrack.list": 20000, "journal.recent": 2000, "journal.openvpn.history": 50000}
TIMEOUTS = {"conntrack.list": 30, "journal.openvpn.history": 40}


def allowed_uids():
    uids = {0}
    for name in os.environ.get("FWC_HELPER_ALLOWED_USERS", "fw-control").split(","):
        try:
            uids.add(pwd.getpwnam(name.strip()).pw_uid)
        except KeyError:
            pass
    return uids


IFNAME_RE = __import__("re").compile(r"^[A-Za-z0-9._@-]{1,15}$")
MAX_IFACES = 64
# tc class/filter exigem `dev <if>`. O CLIENTE continua sem passar argumento algum: a lista de interfaces vem do kernel
# (/sys/class/net), é validada por regex e cada argv tem forma fixa (somente `show`).
TC_PER_IF = {"classes": ["tc", "-j", "-s", "class", "show", "dev"], "filters": ["tc", "-j", "filter", "show", "dev"],
             "ingress_filters": ["tc", "-j", "filter", "show", "dev", None, "ingress"]}


def _tc_per_interface() -> dict:
    try:
        names = sorted(n for n in os.listdir("/sys/class/net") if IFNAME_RE.match(n))[:MAX_IFACES]
    except OSError as e:
        return {"ok": False, "error": f"list interfaces: {e}"}
    out = {}
    for n in names:
        row = {}
        for key, tpl in TC_PER_IF.items():
            argv = [n if a is None else a for a in tpl] + ([] if None in tpl else [n])
            r = run_argv(argv, "tc.perif", timeout=5)
            if not r["ok"]:
                row[key] = None
                row.setdefault("errors", []).append(f"{key}: rc={r['rc']}")
                continue
            try:
                row[key] = json.loads(r["stdout"]) if r["stdout"].strip() else []
            except json.JSONDecodeError:
                row[key] = None
                row.setdefault("errors", []).append(f"{key}: json")
        out[n] = row
    return {"ok": True, "rc": 0, "stdout": json.dumps(out), "truncated": len(names) >= MAX_IFACES}


def _audit_netfilter() -> dict:
    """NETFILTER_CFG do auditd + sockets NETLINK_NETFILTER abertos: quem escreve no firewall, por processo. Só leitura."""
    from . import audit_writers as aw
    try:
        data = {"events": aw.parse_audit(aw.read_audit_tail()), "holders": aw.netlink_holders(),
                "audit_log_readable": any(os.access(p, os.R_OK) for p in aw.AUDIT_FILES)}
    except Exception as e:     # nunca derruba o helper
        return {"ok": False, "rc": -1, "error": str(e)[:200]}
    return {"ok": True, "rc": 0, "stdout": json.dumps(data), "truncated": False}


DYNAMIC_OPS = {"tc.perif": _tc_per_interface, "audit.netfilter": _audit_netfilter}


def run_op(op: str) -> dict:
    if op in DYNAMIC_OPS:
        return DYNAMIC_OPS[op]()
    argv = OPS.get(op)
    if argv is None:
        return {"ok": False, "error": "unknown op"}
    return run_argv(argv, op)


def run_argv(argv: list, op: str, timeout: float = None) -> dict:
    """Stream the child's stdout and stop at MAX_OUT bytes / MAX_LINES lines (review #11): never buffer unbounded output."""
    import time
    deadline = time.monotonic() + (timeout or TIMEOUTS.get(op, 15))
    p = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    out, size, lines, truncated = [], 0, 0, False
    try:
        for line in p.stdout:
            size += len(line)
            lines += 1
            if size > MAX_OUT or lines > MAX_LINES.get(op, 10 ** 9):
                truncated = True
                break
            out.append(line)
            if time.monotonic() > deadline:
                truncated = True
                break
    finally:
        # Only kill when WE stopped reading (truncated/deadline). After a clean EOF the child may not have exited yet:
        # killing it then produced rc=-9 and a false "op failed" (collector.error "sysctl failed: -9", 2026-11-21).
        if truncated and p.poll() is None:
            p.kill()
        try:
            p.wait(timeout=max(1.0, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait(timeout=5)
            truncated = True
    rc = p.returncode
    ok = (rc == 0 or truncated or op == "units")
    return {"ok": ok, "rc": rc, "stdout": "".join(out), "truncated": truncated}


def handle(conn: socket.socket, uids):
    creds = conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i"))
    pid, uid, gid = struct.unpack("3i", creds)
    if uid not in uids:
        conn.sendall(b'{"ok":false,"error":"peer not allowed"}\n')
        return
    conn.settimeout(5)
    buf = b""
    while b"\n" not in buf and len(buf) < 256:
        chunk = conn.recv(256)
        if not chunk:
            break
        buf += chunk
    try:
        req = json.loads(buf.split(b"\n")[0] or b"{}")
        op = req.get("op") if isinstance(req, dict) and set(req) == {"op"} else None
    except (json.JSONDecodeError, UnicodeDecodeError):
        op = None
    conn.settimeout(60)
    conn.sendall((json.dumps(run_op(op) if isinstance(op, str) else {"ok": False, "error": "bad request"}) + "\n").encode())


def serve(sock: socket.socket, once=False):
    uids = allowed_uids()
    while True:
        conn, _ = sock.accept()
        with conn:
            try:
                handle(conn, uids)
            except (OSError, ValueError):
                pass
        if once:
            return


def client(op: str, path: str = None, timeout=60) -> dict:
    path = path or os.environ.get("FWC_SNAPSHOT_SOCKET", "/run/fw-control/snapshot.sock")
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(timeout)
    s.connect(path)
    s.sendall((json.dumps({"op": op}) + "\n").encode())
    data = b""
    while True:
        c = s.recv(1 << 20)
        if not c:
            break
        data += c
        if data.endswith(b"\n"):
            break
    s.close()
    return json.loads(data)


def main():
    if os.environ.get("LISTEN_FDS") == "1":       # systemd socket activation
        sock = socket.socket(fileno=3)
    else:
        path = sys.argv[1] if len(sys.argv) > 1 else "/run/fw-control/snapshot.sock"
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        if os.path.exists(path):
            os.unlink(path)
        sock.bind(path)
        os.chmod(path, 0o660)
        sock.listen(8)
    serve(sock)


if __name__ == "__main__":
    main()
