"""fw-control-linkmon — saúde real de cada link e failover automático (owner 2026-12-02).

A cada 10 s, para cada link do documento de rotas CONFIRMADO:
  * gateway: 1 ping pela interface (enlace direto, sem depender de rota);
  * internet: 1 ping a cada alvo (1.1.1.1, 9.9.9.9, 8.8.8.8) com ORIGEM no IP do link — só é feito quando a regra
    "respostas pelo mesmo link" do painel existe no kernel; sem ela o ping sairia pela rota padrão e mediria o link errado
    (nesse caso o estado é NOT_CONFIGURED, nunca um UP falso).
Link UP = pelo menos 1 alvo respondeu na rodada.

Failover (só se ligado e confirmado no painel):
  principal DOWN por 3 rodadas seguidas (~30 s) E reserva UP nas 3 últimas → pede `failover backup` ao helper;
  em reserva, principal UP por 6 rodadas seguidas (~60 s) → `failover primary`.
Grava observed/links_health.json (+ eventos). Usuário fw-control, só CAP_NET_RAW (ping).
"""
from __future__ import annotations

import json
import os
import re
import statistics
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Dict, List, Optional

TARGETS = ["1.1.1.1", "9.9.9.9", "8.8.8.8"]
INTERVAL = 10
WINDOW = 30
DOWN_ROUNDS, UP_ROUNDS = 3, 6
OBS = os.environ.get("FWC_OBSERVED_DIR", "/var/lib/fw-control/observed")
RTT_RE = re.compile(r"time=([\d.]+) ms")


def ping(src_or_if: str, target: str, timeout=1) -> Optional[float]:
    try:
        r = subprocess.run(["ping", "-n", "-q", "-c", "1", "-W", str(timeout), "-I", src_or_if, target],
                           capture_output=True, text=True, timeout=timeout + 2)
    except (OSError, subprocess.TimeoutExpired):
        return None
    if r.returncode != 0:
        return None
    m = re.search(r"= ([\d.]+)/", r.stdout)
    return float(m.group(1)) if m else 0.0


class Monitor:
    def __init__(self, helper_call, pinger=ping, now=time.time, obs_dir=OBS):
        self.call, self.ping, self.now, self.obs = helper_call, pinger, now, obs_dir
        self.hist: Dict[str, List[dict]] = {}
        self.events: List[dict] = []

    def _event(self, **e):
        e = {"ts": self.now(), **e}
        self.events = (self.events + [e])[-200:]

    def round(self) -> dict:
        st = self.call({"op": "routes_status"})
        doc = (st.get("active") or {}).get("doc") or {"links": [], "failover": {"enabled": False}}
        kernel_rules = {(r.get("src"), r.get("table")) for r in ((st.get("kernel") or {}).get("rules") or [])}
        out = []
        with ThreadPoolExecutor(max_workers=8) as ex:
            futs = {}
            for l in doc["links"]:
                routed = (l["src"], str(l["table"])) in kernel_rules
                futs[l["id"]] = (l, routed, ex.submit(self.ping, l["iface"], l["gw"]),
                                 [ex.submit(self.ping, l["src"], t) for t in TARGETS] if routed else [])
            for lid, (l, routed, gwf, tf) in futs.items():
                gw = gwf.result()
                res = [f.result() for f in tf]
                ok = [x for x in res if x is not None]
                state = "NOT_CONFIGURED" if not routed else ("UP" if ok else "DOWN")
                h = (self.hist.get(lid, []) + [{"ts": self.now(), "state": state, "ok": len(ok), "n": len(res),
                                                "rtt": statistics.median(ok) if ok else None, "gw": gw}])[-WINDOW:]
                self.hist[lid] = h
                tot = sum(x["n"] for x in h)
                out.append({**l, "state": state, "gateway_ok": gw is not None, "gateway_rtt_ms": gw,
                            "rtt_ms": statistics.median(ok) if ok else None,
                            "loss_pct": round(100 * (1 - sum(x["ok"] for x in h) / tot), 1) if tot else None,
                            "last_ok": max((x["ts"] for x in h if x["state"] == "UP"), default=None),
                            "history": [{"ts": x["ts"], "state": x["state"], "rtt": x["rtt"]} for x in h]})
        fo = self._decide(doc, st.get("failover") or {}, out)
        data = {"links": out, "failover": {**(st.get("failover") or {}), "enabled": doc["failover"]["enabled"], **fo},
                "targets": TARGETS, "interval_s": INTERVAL, "events": self.events[-50:]}
        self._write(data)
        return data

    def _streak(self, lid: str, state: str) -> int:
        n = 0
        for x in reversed(self.hist.get(lid, [])):
            if x["state"] != state:
                break
            n += 1
        return n

    def _decide(self, doc, fstate, links) -> dict:
        if not doc["failover"]["enabled"]:
            return {"decision": "desligado"}
        prim = next((l for l in links if l["role"] == "primary"), None)
        back = next((l for l in links if l["role"] == "backup"), None)
        if not prim or not back:
            return {"decision": "incompleto"}
        on_backup = bool(fstate.get("on_backup"))
        if not on_backup and self._streak(prim["id"], "DOWN") >= DOWN_ROUNDS:
            if self._streak(back["id"], "UP") >= DOWN_ROUNDS:
                r = self.call({"op": "failover", "state": "backup", "author": "linkmon"})
                self._event(kind="FAILOVER_TO_BACKUP", ok=r.get("ok"), error=r.get("error"))
                return {"decision": "passou para o reserva", "ok": r.get("ok")}
            return {"decision": "principal fora, mas reserva também indisponível — nada a fazer"}
        if on_backup and self._streak(prim["id"], "UP") >= UP_ROUNDS:
            r = self.call({"op": "failover", "state": "primary", "author": "linkmon"})
            self._event(kind="BACK_TO_PRIMARY", ok=r.get("ok"), error=r.get("error"))
            return {"decision": "voltou para o principal", "ok": r.get("ok")}
        return {"decision": "no reserva" if on_backup else "normal"}

    def _write(self, data):
        p = os.path.join(self.obs, "links_health.json")
        tmp = p + ".tmp"
        with open(tmp, "w") as f:
            json.dump({"collected_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(self.now())), "data": data}, f)
        os.replace(tmp, p)


def main():
    from .apply_helper import client

    def call(req):
        try:
            return client(req, timeout=30)
        except (OSError, ValueError) as e:
            return {"ok": False, "error": str(e)[:200]}
    m = Monitor(call)
    while True:
        t0 = time.monotonic()
        try:
            m.round()
        except Exception as e:     # noqa: BLE001 — o monitor nunca morre por um erro de rodada
            m._event(kind="ERROR", error=str(e)[:200])
        time.sleep(max(1.0, INTERVAL - (time.monotonic() - t0)))


if __name__ == "__main__":
    main()
