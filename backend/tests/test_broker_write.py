import subprocess
import pytest
from fwcontrol.broker_write import LabTransaction
from fwcontrol.gate import AdoptionNotAuthorized
from fwcontrol.compiler import render, tag


class FakeKernel:
    """Records commands; simulates a netns nftables. Never touches the host."""
    def __init__(self, fail_on=None):
        self.cmds, self.table, self.fail_on = [], "", fail_on

    def __call__(self, argv, stdin=None):
        self.cmds.append((argv, stdin))
        assert argv[:3] == ["ip", "netns", "exec"] or argv[0] in ("systemd-run", "systemctl")
        if argv[0] == "ip":
            assert argv[3].startswith("fwc-lab-")
        rc, out = 0, ""
        if self.fail_on and self.fail_on in " ".join(argv):
            rc = 1
        elif argv[-3:] == ["list", "table", "inet"] or "list" in argv:
            rc, out = (0, self.table) if self.table else (1, "")
        elif argv[-2:] == ["-f", "-"] and "-c" not in argv:
            self.table = stdin
        elif argv[-2] == "-f" and argv[-1].endswith(".lkg.nft"):
            self.table = open(argv[-1]).read().split("delete table inet fwcontrol\n", 1)[1]
        return subprocess.CompletedProcess(argv, rc, out, "err" if rc else "")


def test_production_target_impossible(tmp_path):
    for bad in ("root", "default", "", "fwc-lab-../x", "init_net"):
        with pytest.raises(AdoptionNotAuthorized):
            LabTransaction(bad, runner=FakeKernel(), state_dir=str(tmp_path))


def test_apply_confirm_and_rollback(tmp_path, doc):
    k = FakeKernel()
    tx = LabTransaction("fwc-lab-fw", runner=k, state_dir=str(tmp_path))
    text = render(doc).text
    r = tx.apply(text, [tag(doc.policies[0].id)], 60)
    assert r["result"] == "WAITING_CONFIRMATION"
    states = [s["state"] for s in r["timeline"]]
    assert states == ["PRECHECK", "VALIDATING", "BACKUP", "APPLYING", "VERIFYING", "WAITING_CONFIRMATION"]
    assert any(c[0][0] == "systemd-run" and "--on-active=60" in c[0] for c in k.cmds)   # independent watchdog
    assert not any("flush" in " ".join(c[0]) + (c[1] or "") .split("\n")[0] for c in k.cmds)
    assert tx.rollback("teste")["result"] == "RESTORED"
    assert k.table == ""                       # no previous table -> rollback removes product table only


def test_verify_failure_rolls_back(tmp_path, doc):
    k = FakeKernel()
    tx = LabTransaction("fwc-lab-fw", runner=k, state_dir=str(tmp_path))
    r = tx.apply(render(doc).text, ["fwc:doesnotexist"], 60)
    assert r["result"] == "ROLLED_BACK" and r["timeline"][-1]["state"] == "RESTORED"


def test_invalid_syntax_never_applied(tmp_path, doc):
    k = FakeKernel(fail_on="-c")
    r = LabTransaction("fwc-lab-fw", runner=k, state_dir=str(tmp_path)).apply(render(doc).text, [], 60)
    assert r["result"] == "FAILED" and r["stage"] == "VALIDATING"
    assert not any(c[0][-2:] == ["-f", "-"] and "-c" not in c[0] for c in k.cmds)
