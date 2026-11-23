"""Histórico de versões OBSERVADAS do firewall/rotas: listar, comparar (diff por objeto) e baixar o texto. Somente leitura."""
from __future__ import annotations

import re
from typing import Optional

from fastapi import Depends
from fastapi.responses import PlainTextResponse

from .. import timeutil
from ..drift import diff_objects, parse_objects
from ..versions import VersionStore
from .core import Ctx, Problem

HASH_RE = re.compile(r"^[0-9a-f]{64}$")


def _scope(scope: str) -> str:
    if scope not in ("ruleset", "routing"):
        raise Problem(422, "VALIDATION", "escopo inválido")
    return scope


def _epoch(iso: str) -> Optional[float]:
    try:
        return timeutil.parse(iso).timestamp()
    except (ValueError, TypeError, AttributeError):
        return None


def register(app, st, perm):
    o = st.observed

    def _writers_between(t0: Optional[float], t1: Optional[float]) -> list:
        """Quem alterou o netfilter (kernel NETFILTER_CFG) entre a versão anterior e esta. Exclui netns isolado."""
        raw = o.data("nf_writers")
        if not isinstance(raw, dict) or t1 is None:
            return []
        out = {}
        for e in raw.get("events", []):
            if e.get("netns") == "isolated" or not (t0 is None or e["ts"] > t0 - 5) or e["ts"] > t1 + 5:
                continue
            k = (e.get("parent_exe") or e.get("exe") or e.get("comm"), e.get("launched_by"), e.get("auid"))
            w = out.setdefault(k, {"exe": e.get("exe") or e.get("comm"), "parent_exe": e.get("parent_exe"), "launched_by": e.get("launched_by"),
                                   "login_user": e.get("auid"), "changes": 0, "tables": set()})
            w["changes"] += 1
            w["tables"].add(e["table"])
        return [{**w, "tables": sorted(w["tables"])} for w in out.values()]

    @app.get("/api/v1/history/versions")
    def versions(scope: str = "ruleset", ctx: Ctx = Depends(perm("policy.read"))):
        scope = _scope(scope)
        idx = VersionStore(st.settings.observed_dir, scope).index()
        stt = o.data("drift_state" if scope == "ruleset" else "drift_routes_state") or {}
        items, prev_t = [], None
        for e in idx:
            t = _epoch(e["ts"]) if not e["ts"].startswith("0000") else None
            items.append({**e, "current": e["hash"] == stt.get("last_hash"), "baseline": e["hash"] == stt.get("baseline_hash"),
                          "writers": _writers_between(prev_t, t) if scope == "ruleset" and prev_t is not None else [],
                          "writers_window": [prev_t, t] if prev_t else None})
            prev_t = t if t is not None else prev_t
        items.reverse()
        return {"source": "OBSERVED", "scope": scope, "items": items, "kernel_audit_available": isinstance(o.data("nf_writers"), dict),
                "note": "Uma versão é gravada a cada mudança real (hash) detectada pelo coletor (ciclo de 60 s). Contadores não entram. "
                        "Autoria: alterações registradas pelo kernel entre a versão anterior e esta."}

    @app.get("/api/v1/history/versions/diff")
    def versions_diff(scope: str, a: str, b: str, ctx: Ctx = Depends(perm("policy.read"))):
        scope = _scope(scope)
        if not HASH_RE.match(a) or not HASH_RE.match(b):
            raise Problem(422, "VALIDATION", "hash inválido")
        vs = VersionStore(st.settings.observed_dir, scope)
        ta, tb = vs.load(a), vs.load(b)
        if ta is None or tb is None:
            raise Problem(404, "NOT_FOUND", "versão não encontrada (pode ter sido podada pelo limite de retenção)")
        d = diff_objects(parse_objects(ta), parse_objects(tb))
        return {"scope": scope, "a": a, "b": b, "diff": d, "identical": a == b,
                "summary": {k: len(v) for k, v in d.items()}}

    @app.get("/api/v1/history/versions/{h}/text")
    def version_text(h: str, scope: str = "ruleset", ctx: Ctx = Depends(perm("policy.read"))):
        scope = _scope(scope)
        if not HASH_RE.match(h):
            raise Problem(422, "VALIDATION", "hash inválido")
        t = VersionStore(st.settings.observed_dir, scope).load(h)
        if t is None:
            raise Problem(404, "NOT_FOUND", "versão não encontrada")
        st.audit.write(ctx.username, "history.version.download", "SUCCESS", target=f"{scope}:{h[:16]}", source_ip=ctx.ip, session=ctx.session_id)
        return PlainTextResponse(t, headers={"Content-Disposition": f'attachment; filename="{scope}-{h[:12]}.nft"'})
