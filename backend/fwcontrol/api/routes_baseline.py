"""Aceitar o estado atual do firewall/rotas como nova baseline do drift (ação do PRODUTO; não altera o firewall).

Fluxo: operador revisa o diff → POST com o hash que revisou + motivo (config.approve + reautenticação) → pedido gravado em
observed/requests → o coletor (dono do estado do drift) aplica no próximo ciclo SOMENTE se o estado atual ainda for o mesmo hash.
"""
from __future__ import annotations

import json
import os
import re
import secrets

from fastapi import Depends
from pydantic import BaseModel, Field

from .. import timeutil
from .core import Ctx, Problem

HASH_RE = re.compile(r"^[0-9a-f]{64}$")


class AcceptIn(BaseModel):
    scope: str = Field(..., pattern="^(ruleset|routing)$")
    expected_hash: str = Field(..., min_length=64, max_length=64)
    reason: str = Field(..., min_length=5, max_length=200)


def register(app, st, perm, reauth):
    o = st.observed

    @app.post("/api/v1/observed/drift/accept")
    def accept_baseline(body: AcceptIn, ctx: Ctx = Depends(perm("config.approve"))):
        reauth(ctx)
        if not HASH_RE.match(body.expected_hash):
            raise Problem(422, "VALIDATION", "hash inválido")
        state = o.data("drift_state" if body.scope == "ruleset" else "drift_routes_state") or {}
        if state.get("last_hash") != body.expected_hash:
            raise Problem(409, "STATE_CHANGED", "O estado atual não é o que foi revisado; atualize a tela e revise de novo.")
        if state.get("baseline_hash") == body.expected_hash:
            raise Problem(409, "ALREADY_BASELINE", "Este estado já é a baseline.")
        d = os.path.join(st.settings.observed_dir, "requests")
        os.makedirs(d, mode=0o750, exist_ok=True)
        rid = secrets.token_hex(6)
        tmp = os.path.join(d, f".baseline_accept_{body.scope}.tmp")
        with open(tmp, "w") as f:
            json.dump({"id": rid, "scope": body.scope, "expected_hash": body.expected_hash, "by": ctx.username, "reason": body.reason,
                       "ts": timeutil.iso()}, f)
        os.replace(tmp, os.path.join(d, f"baseline_accept_{body.scope}.json"))
        st.audit.write(ctx.username, "drift.baseline.accept.request", "SUCCESS", target=f"{body.scope}:{body.expected_hash[:16]}",
                       reason=body.reason, source_ip=ctx.ip, session=ctx.session_id)
        return {"accepted": "PENDING", "request_id": rid, "note": "aplicado pelo coletor no próximo ciclo (≤ 60 s)"}

    @app.get("/api/v1/observed/drift/accept/{scope}")
    def accept_status(scope: str, ctx: Ctx = Depends(perm("policy.read"))):
        if scope not in ("ruleset", "routing"):
            raise Problem(422, "VALIDATION", "escopo inválido")
        pending = os.path.exists(os.path.join(st.settings.observed_dir, "requests", f"baseline_accept_{scope}.json"))
        return {"pending": pending, "last_result": o.data(f"baseline_accept_result_{scope}"),
                "last_result_at": o.collected_at(f"baseline_accept_result_{scope}")}
