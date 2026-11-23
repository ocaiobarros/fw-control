"""Histórico de contadores por regra (rule_id) para LAST HIT e UNUSED com base temporal.

O coletor observa os contadores a cada ciclo lento (~60 s). Para cada regra com `counter`:
  first_seen     primeira vez que a regra (rule_id) foi vista com contador
  last_increase  último ciclo em que pacotes AUMENTARAM (resolução = intervalo do coletor) → "último hit (aprox.)"
  observed_s     tempo observado contínuo
UNUSED só quando observada por >= UNUSED_MIN_S sem nenhum aumento (nunca por contador = 0 instantâneo).
Contador que diminui = ruleset recarregado → reinicia a base (não conta como hit).
"""
from __future__ import annotations

from typing import Dict, Optional

UNUSED_MIN_S = 24 * 3600
MAX_RULES = 20000


def update(state: Dict[str, dict], counters: Dict[str, Optional[int]], now: float) -> Dict[str, dict]:
    out: Dict[str, dict] = {}
    for rid, pk in counters.items():
        if pk is None:
            continue
        prev = state.get(rid)
        if prev is None:
            out[rid] = {"first_seen": now, "packets": pk, "last_increase": None, "reset": False}
            continue
        e = dict(prev)
        if pk > prev["packets"]:
            e["last_increase"] = now
        elif pk < prev["packets"]:            # contador zerou (reload): nova base, histórico de "sem uso" recomeça
            e.update({"first_seen": now, "last_increase": None, "reset": True})
        e["packets"] = pk
        out[rid] = e
        if len(out) >= MAX_RULES:
            break
    return out                                   # regras que sumiram saem do estado


def classify(e: Optional[dict], now: float) -> dict:
    """{'usage': ACTIVE|UNUSED|NOT_ENOUGH_DATA|NO_COUNTER, 'last_hit': epoch|None, 'observed_s': int|None}"""
    if e is None:
        return {"usage": "NO_COUNTER", "last_hit": None, "observed_s": None}
    obs = int(now - e["first_seen"])
    if e.get("last_increase"):
        return {"usage": "ACTIVE", "last_hit": e["last_increase"], "observed_s": obs}
    if obs >= UNUSED_MIN_S:
        return {"usage": "UNUSED", "last_hit": None, "observed_s": obs}
    return {"usage": "NOT_ENOUGH_DATA", "last_hit": None, "observed_s": obs}
