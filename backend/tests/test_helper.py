import json, os, socket, threading
import pytest
from fwcontrol import snapshot_helper as sh
from fwcontrol.collector import parse_easyrsa_index, parse_openvpn_status


def test_ops_are_enumerated_and_read_only():
    forbidden = ("-f", "flush", "add", "del", "delete", "replace", "-F", "-D", "-w", "set", "restart", "stop", "start")
    for op, argv in sh.OPS.items():
        ldap = argv[0] == "env" and len(argv) > 3 and argv[3] == "ldapsearch"   # -D = bind DN (leitura), não 'delete'
        assert not any(a in forbidden and not (ldap and a == "-D") for a in argv), op
        assert argv[0] in ("nft", "ip", "tc", "conntrack", "bpftool", "systemctl", "sysctl", "cat", "ss", "openssl", "journalctl", "env")
        if argv[0] == "env":   # só ldapsearch read-only com senha em arquivo (-y), nunca em argv
            assert argv[3] == "ldapsearch" and "-y" in argv and "-w" not in argv and "-W" not in argv and not any(a in ("ldapmodify", "ldapadd", "ldapdelete") for a in argv)
        if argv[0] == "journalctl":
            assert "-f" not in argv and "--follow" not in argv and "-n" in argv and "--since" in argv and not any(a.startswith(("--vacuum", "--rotate", "--flush")) for a in argv)
        if argv[0] == "openssl":
            assert "-noout" in argv and "-out" not in argv and not any("private" in a or a.endswith(".key") for a in argv)
        if argv[0] == "systemctl":
            assert argv[1] == "is-active"
        if argv[0] == "cat":
            assert argv[1] in ("/run/openvpn-server/status-infra.log", "/etc/openvpn/infra-pki/index.txt", "/proc/modules", "/etc/openvpn/server/infra.conf",
                               "/run/openvpn-server/status-infra-ad.log", "/etc/openvpn/server/infra-ad.conf")


def _serve(tmp_path, allowed):
    path = str(tmp_path / "s.sock")
    srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    srv.bind(path); srv.listen(1)
    os.environ["FWC_HELPER_ALLOWED_USERS"] = allowed
    t = threading.Thread(target=sh.serve, args=(srv, True), daemon=True); t.start()
    return path, t


def test_unknown_op_and_extra_fields_rejected(tmp_path):
    path, t = _serve(tmp_path, "root")
    s = socket.socket(socket.AF_UNIX); s.connect(path)
    s.sendall(b'{"op":"nft.ruleset.json","argv":["nft","flush","ruleset"]}\n')
    assert json.loads(s.recv(4096)) == {"ok": False, "error": "bad request"}
    t.join(2)


def test_bad_op(tmp_path):
    path, t = _serve(tmp_path, "root")
    r = sh.client("shell", path)
    assert r == {"ok": False, "error": "unknown op"}


def test_openvpn_parsers():
    st = "TITLE,OpenVPN\nHEADER,CLIENT_LIST,Common Name,Real Address,Virtual Address,Virtual IPv6 Address,Bytes Received,Bytes Sent,Connected Since,Connected Since (time_t),Username,Client ID,Peer ID,Data Channel Cipher\nCLIENT_LIST,InfraMais-joao,198.51.100.7:5000,192.168.50.4,,100,200,2026-11-21 10:00:00,0,UNDEF,1,0,AES-256-GCM\n"
    r = parse_openvpn_status(st)
    assert r["clients"][0]["common_name"] == "InfraMais-joao" and r["clients"][0]["bytes_sent"] == 200
    idx = "V\t361002001832Z\t\t01\tunknown\t/CN=InfraMais-joao\nR\t361002001832Z\t261005005023Z\t02\tunknown\t/CN=InfraMais-x\n"
    r = parse_easyrsa_index(idx)
    assert r[0]["status"] == "VALID" and r[0]["expires"].startswith("2036-10-02") and r[1]["status"] == "REVOKED"


def test_tc_per_interface_fixed_argv(monkeypatch):
    calls = []
    monkeypatch.setattr(sh.os, "listdir", lambda p: ["enp1s0", "bad;name", "tun1", "x" * 20])
    def fake(argv, op, timeout=None):
        calls.append(argv)
        return {"ok": True, "rc": 0, "stdout": "[]" if "filter" in argv else "", "truncated": False}
    monkeypatch.setattr(sh, "run_argv", fake)
    r = sh.run_op("tc.perif")
    data = json.loads(r["stdout"])
    assert set(data) == {"enp1s0", "tun1"}                         # nomes inválidos descartados
    assert data["enp1s0"] == {"classes": [], "filters": [], "ingress_filters": []}
    for a in calls:
        assert a[:2] == ["tc", "-j"] and "show" in a and a[a.index("dev") + 1] in ("enp1s0", "tun1")
        assert not any(x in ("add", "del", "delete", "replace", "change") for x in a)
    assert ["tc", "-j", "filter", "show", "dev", "tun1", "ingress"] in calls


def test_tc_per_interface_failure_is_unknown(monkeypatch):
    monkeypatch.setattr(sh.os, "listdir", lambda p: ["enp1s0"])
    monkeypatch.setattr(sh, "run_argv", lambda argv, op, timeout=None: {"ok": False, "rc": 2, "stdout": "", "truncated": False})
    data = json.loads(sh.run_op("tc.perif")["stdout"])
    assert data["enp1s0"]["classes"] is None and data["enp1s0"]["errors"]


def test_collector_accepts_every_op_it_calls(monkeypatch):
    """Regressão 0.1.19: o coletor recusava ops dinâmicas novas (allowlist própria) → dados vazios."""
    import re, pathlib
    from fwcontrol import collector
    src = pathlib.Path(collector.__file__).read_text()
    called = set(re.findall(r'(?:ro_op|_json)\("([a-z0-9._]+)"', src)) | set(re.findall(r'\("[a-z0-9_]+", "([a-z0-9._]+)"\)', src))
    assert {"tc.perif", "audit.netfilter"} <= called
    monkeypatch.delenv("FWC_COLLECTOR_DIRECT", raising=False)
    monkeypatch.setattr(collector, "client", lambda op: {"ok": True, "stdout": op})
    for op in called:
        assert collector.ro_op(op) == op
