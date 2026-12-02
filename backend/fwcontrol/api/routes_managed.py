"""Regras do painel aplicadas em PRODUÇÃO (gate FIREWALL_MANAGED_RULES, autorizado pelo owner em 2026-12-02).

plan    → valida e mostra exatamente o que será executado (sem tocar no host)
apply   → policy.apply + reautenticação; nasce PENDENTE com desfazer automático em 120 s
confirm → torna definitivo; rollback → desfaz já. Tudo auditado (sem o texto nft no audit, só contagens/ids).
"""
from __future__ import annotations

from typing import List, Optional

from fastapi import Depends
from pydantic import BaseModel, Field

from .. import apply_helper
from .core import Ctx, Problem


class RulesIn(BaseModel):
    rules: List[dict] = Field(default_factory=list, max_items=300)
    reason: Optional[str] = Field(None, max_length=200)


def _call(req: dict) -> dict:
    try:
        r = apply_helper.client(req)
    except (OSError, ValueError) as e:
        raise Problem(503, "APPLY_HELPER_UNAVAILABLE", "Serviço de aplicação indisponível", str(e)[:120])
    if not r.get("ok"):
        code = 422 if r.get("kind") == "VALIDATION" else 500
        raise Problem(code, "MANAGED_" + (r.get("kind") or "ERROR"), r.get("error") or "falha")
    return r


def register(app, st, perm, reauth):
    @app.get("/api/v1/managed/rules")
    def managed_status(ctx: Ctx = Depends(perm("policy.read"))):
        r = _call({"op": "status"})
        return {"gate": "FIREWALL_MANAGED_RULES=AUTHORIZED (owner, 2026-12-02)", **{k: r[k] for k in ("active", "pending", "hooks", "confirm_s")}}

    @app.get("/api/v1/managed/history")
    def managed_history(ctx: Ctx = Depends(perm("policy.read"))):
        return {"events": _call({"op": "history"})["events"]}

    @app.post("/api/v1/managed/plan")
    def managed_plan(body: RulesIn, ctx: Ctx = Depends(perm("policy.write"))):
        r = _call({"op": "plan", "rules": body.rules})
        return {k: r[k] for k in ("rules", "script", "changes", "warnings", "hooks")}

    @app.post("/api/v1/managed/apply")
    def managed_apply(body: RulesIn, ctx: Ctx = Depends(perm("policy.apply"))):
        reauth(ctx)
        try:
            r = _call({"op": "apply", "rules": body.rules, "author": ctx.username, "reason": body.reason or ""})
        except Problem as p:
            st.audit.write(ctx.username, "firewall.managed.apply", "FAILURE", target="production", reason=(body.reason or "")[:200],
                           source_ip=ctx.ip, session=ctx.session_id)
            raise p
        st.audit.write(ctx.username, "firewall.managed.apply", "PENDING", target=f"tx:{r['tx']}",
                       reason=f"{len(r['changes'])} mudança(s); {body.reason or ''}"[:200], source_ip=ctx.ip, session=ctx.session_id)
        return {k: r[k] for k in ("tx", "deadline", "confirm_s", "changes")}

    @app.post("/api/v1/managed/confirm/{tx}")
    def managed_confirm(tx: str, ctx: Ctx = Depends(perm("policy.apply"))):
        r = _call({"op": "confirm", "tx": tx, "author": ctx.username})
        st.audit.write(ctx.username, "firewall.managed.confirm", "SUCCESS", target=f"tx:{tx}", source_ip=ctx.ip, session=ctx.session_id)
        return r

    @app.post("/api/v1/managed/rollback/{tx}")
    def managed_rollback(tx: str, ctx: Ctx = Depends(perm("policy.apply"))):
        r = _call({"op": "rollback", "tx": tx, "author": ctx.username})
        st.audit.write(ctx.username, "firewall.managed.rollback", "SUCCESS", target=f"tx:{tx}", source_ip=ctx.ip, session=ctx.session_id)
        return r
