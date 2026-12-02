"""Escrita em produção: compilador das regras do painel + helper (com runner falso: nada toca o host)."""
import json
import subprocess

import pytest

from fwcontrol import managed
from fwcontrol.apply_helper import CONFIRM_S, Helper, dispatch

IFS = {"lo", "enp3s0", "enp4s0", "enp4s0.20", "tun0", "tun1", "tailscale0"}


def R(i, kind, **kw):
    return {"id": f"r{i:05d}", "kind": kind, **kw}


def test_compile_kinds():
    rules = managed.normalize_all([
        R(1, "ALLOW_IN", iif="enp3s0", proto="udp", dport="1196", description="VPN nova"),
        R(2, "BLOCK_IN", src="203.0.113.0/24"),
        R(3, "PORT_FWD", iif="enp3s0", proto="tcp", dport="8443", to_addr="172.16.0.18", to_port="443"),
        R(4, "ALLOW_FWD", iif="tun1", oif="enp4s0", dst="172.16.0.10", proto="tcp+udp", dport="53,88"),
        R(5, "BLOCK_IN", src="198.51.100.9", enabled=False),
    ], IFS)
    c = managed.compile_rules(rules)
    assert c["input"] == ['iifname "enp3s0" udp dport 1196 accept comment "fwc:m:r00001"',
                          'ip saddr 203.0.113.0/24 drop comment "fwc:m:r00002"']
    assert c["nat"] == ['iifname "enp3s0" tcp dport 8443 dnat to 172.16.0.18:443 comment "fwc:m:r00003"']
    assert c["forward"][0] == 'iifname "enp3s0" ip daddr 172.16.0.18 tcp dport 443 ct status dnat accept comment "fwc:m:r00003:fwd"'
    assert c["forward"][1] == 'iifname "tun1" oifname "enp4s0" ip daddr 172.16.0.10 meta l4proto { tcp, udp } th dport { 53, 88 } accept comment "fwc:m:r00004"'


@pytest.mark.parametrize("rule,msg", [
    (R(1, "BLOCK_IN"), "bloquearia TUDO"),
    (R(1, "ALLOW_IN"), "exige porta ou origem"),
    (R(1, "ALLOW_IN", dport="22"), "exige protocolo"),
    (R(1, "ALLOW_IN", proto="tcp", dport="70000"), "fora de 1-65535"),
    (R(1, "ALLOW_IN", proto="tcp", dport="22", iif="eth9"), "não existe"),
    (R(1, "ALLOW_IN", src="10.0.0.1; drop"), "inválido"),
    (R(1, "ALLOW_IN", src="2001:db8::/32"), "só IPv4"),
    (R(1, "PORT_FWD", proto="tcp", dport="80", to_addr="172.16.0.5"), "interface de entrada"),
    (R(1, "ALLOW_IN", proto="tcp", dport="22", description='x" accept'), "aspas"),
])
def test_validation_rejects(rule, msg):
    with pytest.raises(managed.Invalid, match=msg):
        managed.normalize_all([rule], IFS)


def ruleset(hook=False, emerg=True, fhook=False):
    items = [{"chain": {"family": "ip", "table": "mooo_input", "name": "input", "handle": 1, "hook": "input"}},
             {"rule": {"family": "ip", "table": "mooo_input", "chain": "input", "handle": 4,
                       "expr": [{"match": {"left": {"ct": {"key": "state"}}, "right": "established"}}, {"accept": None}]}},
             {"rule": {"family": "ip", "table": "mooo_input", "chain": "input", "handle": 5,
                       "expr": [{"match": {"left": {"ct": {"key": "state"}}, "right": "invalid"}}, {"drop": None}]}}]
    if hook:
        items.append({"rule": {"family": "ip", "table": "mooo_input", "chain": "input", "handle": 9, "comment": "fwc:hook", "expr": []}})
    if emerg:
        items.append({"chain": {"family": "ip", "table": "mooo_emerg", "name": "emerg_fwd", "handle": 1, "hook": "forward"}})
        if fhook:
            items.append({"rule": {"family": "ip", "table": "mooo_emerg", "chain": "emerg_fwd", "handle": 9, "comment": "fwc:hook", "expr": []}})
    return {"nftables": items}


def test_hooks_and_script():
    h = managed.find_hooks(ruleset())
    assert h["input"] == {"present": False, "after_handle": 5} and h["forward"] == {"present": False, "after_handle": None}
    s = managed.script({"input": ["tcp dport 1 accept"], "forward": [], "nat": []}, h)
    assert "add rule ip mooo_input input position 5 jump fwc_input" in s
    assert "insert rule ip mooo_emerg emerg_fwd jump fwc_forward" in s
    assert "flush chain ip mooo_input fwc_input" in s and "flush chain ip fwcontrol prerouting" in s
    assert managed.find_hooks(ruleset(hook=True))["input"]["present"]
    s2 = managed.script({"input": [], "forward": [], "nat": []}, managed.find_hooks(ruleset(hook=True)))
    assert "jump fwc_input" not in s2                 # desvio já existe: não duplica
    with pytest.raises(managed.Invalid, match="mooo_emerg não existe"):
        managed.script({"input": [], "forward": ["accept"], "nat": []}, managed.find_hooks(ruleset(emerg=False)))
    # nada no script toca regras dos scripts: só add/flush das chains do produto + desvio
    for line in s.splitlines()[2:]:
        assert ("fwc_" in line or "fwcontrol" in line), line


class FakeNft:
    """Simula o nft: aplica o script contando regras por chain; registra chamadas."""
    def __init__(self, fail_apply=False, fail_arm=False):
        self.calls, self.chains, self.hook, self.fhook = [], {}, False, False
        self.fail_apply, self.fail_arm = fail_apply, fail_arm

    def __call__(self, argv, stdin=None):
        self.calls.append((argv, stdin))
        ok = lambda out="": subprocess.CompletedProcess(argv, 0, out, "")
        if argv[:3] == ["/usr/sbin/nft", "-j", "list"]:
            rs = ruleset(hook=self.hook, fhook=self.fhook)
            for (t, c), n in self.chains.items():
                rs["nftables"] += [{"rule": {"family": "ip", "table": t, "chain": c, "handle": 100 + i, "expr": []}} for i in range(n)]
            return ok(json.dumps(rs))
        if argv[0] == "systemd-run":
            return subprocess.CompletedProcess(argv, 1, "", "dbus") if self.fail_arm else ok()
        if argv[:2] == ["/usr/sbin/nft", "-c"]:
            return ok()
        if argv[:2] == ["/usr/sbin/nft", "-f"]:
            if self.fail_apply:
                return subprocess.CompletedProcess(argv, 1, "", "Error")
            self.chains = {}
            for l in stdin.splitlines():
                p = l.split()
                if l.startswith("add rule") and "jump fwc_" not in l:
                    self.chains[(p[3], p[4])] = self.chains.get((p[3], p[4]), 0) + 1
                if "jump fwc_input" in l:
                    self.hook = True
                if "jump fwc_forward" in l:
                    self.fhook = True
            return ok()
        return ok()


def helper(tmp_path, nft, t=[1000.0]):
    return Helper(runner=nft, state=str(tmp_path), ifaces=lambda: IFS, kmod=lambda text: (True, []), now=lambda: t[0])


RULES = [R(1, "ALLOW_IN", iif="enp3s0", proto="udp", dport="1196")]


def test_apply_pending_confirm(tmp_path):
    nft = FakeNft()
    clock = [1000.0]
    h = helper(tmp_path, nft, clock)
    r = dispatch(h, {"op": "apply", "rules": RULES, "author": "admin"})
    assert r["ok"], r
    argv = [c[0] for c in nft.calls]
    i_arm = next(i for i, a in enumerate(argv) if a[0] == "systemd-run")
    i_apply = next(i for i, a in enumerate(argv) if a[:2] == ["/usr/sbin/nft", "-f"])
    assert i_arm < i_apply                                 # desfazer automático armado ANTES de aplicar
    assert f"--on-active={CONFIRM_S}" in argv[i_arm]
    st = dispatch(h, {"op": "status"})
    assert st["pending"]["tx"] == r["tx"] and st["active"]["rules"] == []
    assert dispatch(h, {"op": "apply", "rules": RULES, "author": "admin"})["kind"] == "VALIDATION"   # só uma pendente
    c = dispatch(h, {"op": "confirm", "tx": r["tx"], "author": "admin"})
    assert c["committed"]
    st = dispatch(h, {"op": "status"})
    assert st["pending"] is None and st["active"]["rules"][0]["id"] == "r00001"
    assert ["systemctl", "stop", f"fwc-rollback-{r['tx']}.timer"] in [c[0] for c in nft.calls]


def test_watchdog_rollback_restores_previous(tmp_path):
    nft = FakeNft()
    h = helper(tmp_path, nft)
    r = dispatch(h, {"op": "apply", "rules": RULES, "author": "admin"})
    assert nft.chains[("mooo_input", "fwc_input")] == 1
    rb = dispatch(h, {"op": "rollback", "tx": r["tx"], "author": "watchdog"})
    assert rb["restored"] and nft.chains.get(("mooo_input", "fwc_input"), 0) == 0
    assert dispatch(h, {"op": "status"})["pending"] is None
    assert dispatch(h, {"op": "confirm", "tx": r["tx"], "author": "admin"})["kind"] == "VALIDATION"   # tarde demais


def test_confirm_after_deadline_refused(tmp_path):
    clock = [1000.0]
    h = helper(tmp_path, FakeNft(), clock)
    r = dispatch(h, {"op": "apply", "rules": RULES, "author": "admin"})
    clock[0] += CONFIRM_S + 1
    assert "expirado" in dispatch(h, {"op": "confirm", "tx": r["tx"], "author": "admin"})["error"]


def test_no_watchdog_no_apply(tmp_path):
    nft = FakeNft(fail_arm=True)
    h = helper(tmp_path, nft)
    r = dispatch(h, {"op": "apply", "rules": RULES, "author": "admin"})
    assert not r["ok"] and "desfazer automático" in r["error"]
    assert not any(a[:2] == ["/usr/sbin/nft", "-f"] for a, _ in nft.calls)
    assert dispatch(h, {"op": "status"})["pending"] is None


def test_failed_apply_disarms_and_clears(tmp_path):
    nft = FakeNft(fail_apply=True)
    h = helper(tmp_path, nft)
    r = dispatch(h, {"op": "apply", "rules": RULES, "author": "admin"})
    assert not r["ok"] and dispatch(h, {"op": "status"})["pending"] is None
    assert any(a[:2] == ["systemctl", "stop"] for a, _ in nft.calls)


def test_kmod_guard_refuses(tmp_path):
    h = Helper(runner=FakeNft(), state=str(tmp_path), ifaces=lambda: IFS, kmod=lambda text: (False, ["nft_foo"]))
    r = dispatch(h, {"op": "plan", "rules": RULES})
    assert not r["ok"] and "INC-001" in r["error"]


def test_reapply_after_reboot_with_expired_pending_rolls_back(tmp_path):
    clock = [1000.0]
    nft = FakeNft()
    h = helper(tmp_path, nft, clock)
    dispatch(h, {"op": "apply", "rules": RULES, "author": "admin"})
    clock[0] += 3600
    h.reapply()
    assert dispatch(h, {"op": "status"})["pending"] is None and nft.chains.get(("mooo_input", "fwc_input"), 0) == 0


def test_dispatch_rejects_unknown_keys(tmp_path):
    h = helper(tmp_path, FakeNft())
    assert dispatch(h, {"op": "apply", "rules": [], "author": "a", "argv": ["nft", "flush", "ruleset"]})["error"] == "bad request"


def test_guard_reapplies_only_when_scripts_wiped_rules(tmp_path):
    nft = FakeNft()
    h = helper(tmp_path, nft)
    assert h.guard()["noop"] == "sem regras do painel"
    r = dispatch(h, {"op": "apply", "rules": RULES, "author": "admin"})
    dispatch(h, {"op": "confirm", "tx": r["tx"], "author": "admin"})
    n = len(nft.calls)
    assert h.guard()["noop"] == "estado confere"
    assert not any(a[:2] == ["/usr/sbin/nft", "-f"] for a, _ in nft.calls[n:])
    nft.chains, nft.hook, nft.fhook = {}, False, False      # mooo-input-fw.sh rodou: tabela recriada sem o painel
    assert h.guard()["ok"] and nft.chains[("mooo_input", "fwc_input")] == 1 and nft.hook


def test_normalize_is_idempotent():
    """Regras gravadas (já normalizadas) são renormalizadas no reapply/rollback: precisa dar o mesmo resultado."""
    raw = [R(1, "PORT_FWD", iif="enp3s0", proto="tcp", dport="8443", to_addr="172.16.0.18", to_port="443", src="1.2.3.4,5.6.7.0/24"),
           R(2, "ALLOW_FWD", iif="tun1", dst="172.16.0.10", proto="tcp+udp", dport="53,88")]
    once = managed.normalize_all(raw, IFS)
    assert managed.normalize_all(once, IFS) == once


def test_rollback_restores_previous_confirmed_set(tmp_path):
    nft = FakeNft()
    h = helper(tmp_path, nft)
    a = dispatch(h, {"op": "apply", "rules": RULES, "author": "admin"})
    dispatch(h, {"op": "confirm", "tx": a["tx"], "author": "admin"})
    stored = dispatch(h, {"op": "status"})["active"]["rules"]
    b = dispatch(h, {"op": "apply", "rules": stored + [R(2, "BLOCK_IN", src="203.0.113.7")], "author": "admin"})
    assert b["ok"], b and nft.chains[("mooo_input", "fwc_input")] == 2
    assert dispatch(h, {"op": "rollback", "tx": b["tx"], "author": "admin"})["restored"]
    assert nft.chains[("mooo_input", "fwc_input")] == 1
