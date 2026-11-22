"""Verdade da contabilização do conntrack (nf_conntrack_acct).

Com nf_conntrack_acct=0 o kernel NÃO conta pacotes/bytes por fluxo: o valor é desconhecido, não zero.
Este módulo decide o estado (ON/OFF/UNKNOWN) a partir do sysctl observado e das amostras, e agrega
rankings que nunca convertem ausência de contagem em 0 B. Nada aqui altera o host (não liga o sysctl).
"""
from __future__ import annotations

from collections import defaultdict
from typing import Callable, Iterable, Optional

SYSCTL_KEY = "net.netfilter.nf_conntrack_acct"
BYTES_UNAVAILABLE_MSG = "Bytes indisponíveis: contabilização de bytes do conntrack está desabilitada no host."
BYTES_UNKNOWN_MSG = "Bytes indisponíveis: não foi possível determinar se a contabilização do conntrack está habilitada."


def accounting_state(sysctl: Optional[dict], conntrack: Optional[Iterable[dict]]) -> dict:
    raw = (sysctl or {}).get(SYSCTL_KEY)
    samples = list(conntrack or [])
    with_bytes = sum(1 for c in samples if c.get("bytes") is not None)
    if raw == "1":
        state, source = "ON", "sysctl"
    elif raw == "0":
        state, source = "OFF", "sysctl"
    elif with_bytes:
        state, source = "ON", "conntrack-sample"
    else:
        state, source = "UNKNOWN", "not-observed"
    # ON pelo sysctl mas fluxos antigos (anteriores ao ON) podem não ter contadores: só há bytes se a amostra trouxer.
    available = state == "ON" and (with_bytes > 0 or not samples)
    msg = None
    if state == "OFF":
        msg = BYTES_UNAVAILABLE_MSG
    elif state == "UNKNOWN":
        msg = BYTES_UNKNOWN_MSG
    return {"state": state, "source": source, "sysctl_value": raw, "bytes_available": available,
            "sessions_available": True, "flows_with_counters": with_bytes, "flows_sampled": len(samples),
            "message": msg}


def aggregate(conntrack: Iterable[dict], key: Callable[[dict], Optional[str]], n: int = 50,
              bytes_available: Optional[bool] = None) -> list:
    """Ranking por chave. Sem contadores -> bytes=None e ordenação por sessões (nunca por 0 B)."""
    rows = list(conntrack)
    if bytes_available is None:
        bytes_available = any(c.get("bytes") is not None for c in rows)
    agg = defaultdict(lambda: {"sessions": 0, "bytes": 0 if bytes_available else None})
    for c in rows:
        k = key(c)
        if k is None:
            continue
        a = agg[k]
        a["sessions"] += 1
        if bytes_available and c.get("bytes") is not None:
            a["bytes"] += c["bytes"]
    if bytes_available:
        order = sorted(agg.items(), key=lambda kv: (-(kv[1]["bytes"] or 0), -kv[1]["sessions"], kv[0]))
    else:
        order = sorted(agg.items(), key=lambda kv: (-kv[1]["sessions"], kv[0]))
    return [{"key": k, **v} for k, v in order[:n]]
