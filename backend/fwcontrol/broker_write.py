"""fw-control-broker-write — LAB ONLY. NOT packaged for the production firewall (v4 §41).

Transactional apply with commit-confirmed inside a LAB network namespace:
  PRECHECK -> VALIDATING (nft -c in the LAB netns) -> BACKUP (LKG = current product table) -> APPLYING (single nft -f
  transaction replacing only `table inet fwcontrol`) -> VERIFYING (table present + expected rule tags) ->
  WAITING_CONFIRMATION (independent watchdog armed) -> COMMITTED | ROLLING_BACK -> RESTORED.
The watchdog is a separate transient systemd timer (systemd-run --on-active) so rollback happens even if the API,
the broker, the database or the browser die. Every target is re-checked against ^fwc-lab-... and the module guard.
"""
from __future__ import annotations

import json
import os
import subprocess
import time
import uuid
from typing import Callable, List, Optional

from .gate import assert_lab_target
from .kmod_guard import ModuleRequired, check_ruleset

STATE_DIR = os.environ.get("FWC_LAB_STATE", "/var/lib/fw-control/lab")
Runner = Callable[[List[str], Optional[str]], subprocess.CompletedProcess]


def _run(argv: List[str], stdin: Optional[str] = None) -> subprocess.CompletedProcess:
    return subprocess.run(argv, input=stdin, capture_output=True, text=True, timeout=30)


class LabTransaction:
    def __init__(self, netns: str, runner: Runner = _run, state_dir: str = STATE_DIR, table: str = "fwcontrol"):
        self.netns = assert_lab_target(netns)
        self.run, self.dir, self.table = runner, state_dir, table
        self.timeline: List[dict] = []
        os.makedirs(state_dir, mode=0o700, exist_ok=True)

    def _ns(self, *argv) -> List[str]:
        return ["ip", "netns", "exec", self.netns, *argv]

    def _step(self, state, ok=True, detail=""):
        self.timeline.append({"ts": time.time(), "state": state, "ok": ok, "detail": detail})

    def lkg_path(self):
        return os.path.join(self.dir, f"{self.netns}.lkg.nft")

    def apply(self, rendered: str, expected_tags: List[str], confirm_timeout_s: int = 120) -> dict:
        tx = str(uuid.uuid4())
        ok, missing = check_ruleset(rendered)
        if not ok:
            raise ModuleRequired(missing)
        self._step("PRECHECK", True, f"netns {self.netns}")
        r = self.run(self._ns("nft", "-c", "-f", "-"), rendered)
        self._step("VALIDATING", r.returncode == 0, r.stderr[-500:])
        if r.returncode != 0:
            return {"tx": tx, "result": "FAILED", "stage": "VALIDATING", "timeline": self.timeline}
        cur = self.run(self._ns("nft", "list", "table", "inet", self.table), None)
        lkg = cur.stdout if cur.returncode == 0 else ""
        restore = (f"table inet {self.table}\ndelete table inet {self.table}\n" + lkg) if lkg else \
            f"table inet {self.table}\ndelete table inet {self.table}\n"
        with open(self.lkg_path(), "w") as f:
            f.write(restore)
        os.chmod(self.lkg_path(), 0o600)
        self._step("BACKUP", True, "LKG salvo" if lkg else "sem tabela anterior (rollback remove a tabela)")
        r = self.run(self._ns("nft", "-f", "-"), rendered)       # one atomic transaction
        self._step("APPLYING", r.returncode == 0, r.stderr[-500:])
        if r.returncode != 0:
            return {"tx": tx, "result": "FAILED", "stage": "APPLYING", "timeline": self.timeline}
        ver = self.verify(expected_tags)
        self._step("VERIFYING", ver["ok"], json.dumps(ver)[:500])
        if not ver["ok"]:
            self.rollback("verificação falhou")
            return {"tx": tx, "result": "ROLLED_BACK", "stage": "VERIFYING", "timeline": self.timeline}
        unit = f"fwc-lab-rollback-{self.netns}"
        w = self.run(["systemd-run", "--unit", unit, f"--on-active={int(confirm_timeout_s)}", "--timer-property=AccuracySec=1s",
                      "ip", "netns", "exec", self.netns, "nft", "-f", self.lkg_path()], None)
        self._step("WAITING_CONFIRMATION", w.returncode == 0, f"watchdog {unit} em {confirm_timeout_s}s")
        if w.returncode != 0:
            self.rollback("watchdog não pôde ser armado")
            return {"tx": tx, "result": "ROLLED_BACK", "stage": "WATCHDOG", "timeline": self.timeline}
        return {"tx": tx, "result": "WAITING_CONFIRMATION", "rollback_in_s": confirm_timeout_s, "watchdog": unit, "timeline": self.timeline}

    def verify(self, expected_tags: List[str]) -> dict:
        r = self.run(self._ns("nft", "list", "table", "inet", self.table), None)
        missing = [t for t in expected_tags if t not in r.stdout]
        return {"ok": r.returncode == 0 and not missing, "table_present": r.returncode == 0, "missing_tags": missing}

    def confirm(self) -> dict:
        unit = f"fwc-lab-rollback-{self.netns}"
        r = self.run(["systemctl", "stop", f"{unit}.timer"], None)
        self._step("COMMITTED", r.returncode == 0, "watchdog cancelado")
        return {"result": "COMMITTED" if r.returncode == 0 else "CONFIRM_FAILED", "timeline": self.timeline}

    def rollback(self, reason: str) -> dict:
        self._step("ROLLING_BACK", True, reason)
        r = self.run(self._ns("nft", "-f", self.lkg_path()), None)
        self._step("RESTORED", r.returncode == 0, r.stderr[-300:])
        return {"result": "RESTORED" if r.returncode == 0 else "ROLLBACK_FAILED", "timeline": self.timeline}
