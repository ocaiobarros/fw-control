"""Exceções de DNS por origem (owner 2026-12-11: "um recurso pra eu liberar isso via frontend").

GET  /api/v1/dns/exceptions          documento vigente, views de bloqueio existentes, divergência do arquivo
GET  /api/v1/dns/exceptions/recent   nomes bloqueados recentemente para uma máquina (log do unbound)
POST /api/v1/managed/dns/plan        valida e mostra o arquivo exato que será gravado (não toca o host)
POST /api/v1/managed/dns/apply       policy.apply + reautenticação; pendente com desfazer automático em 120 s
Confirmar/desfazer: /api/v1/managed/confirm|rollback/{tx} (mesma barra global).
"""
from __future__ import annotations

from typing import Optional

from fastapi import Depends, Query
from pydantic import BaseModel, Field

from .core import Ctx, Problem
from .routes_managed import _call


class DnsDocIn(BaseModel):
    doc: dict
    reason: Optional[str] = Field(None, max_length=200)


def register(app, st, perm, reauth):
    @app.get("/api/v1/dns/exceptions")
    def dns_exceptions(ctx: Ctx = Depends(perm("policy.read"))):
        r = _call({"op": "dns_status"})
        return {"gate": "DNS_EXCEPTIONS=AUTHORIZED (owner, 2026-12-11)",
                **{k: r[k] for k in ("active", "views", "file", "file_exists", "drift", "error", "confirm_s")}}

    @app.get("/api/v1/dns/exceptions/recent")
    def dns_recent(src: str = Query(..., pattern=r"^\d{1,3}(\.\d{1,3}){3}$"), ctx: Ctx = Depends(perm("policy.read"))):
        r = _call({"op": "dns_recent", "src": src})
        return {k: r[k] for k in ("src", "queries", "blocked", "from", "to")}

    @app.post("/api/v1/managed/dns/plan")
    def dns_plan(body: DnsDocIn, ctx: Ctx = Depends(perm("policy.write"))):
        r = _call({"op": "plan", "domain": "dns", "doc": body.doc})
        return {k: r[k] for k in ("doc", "script", "changes", "warnings")}

    @app.post("/api/v1/managed/dns/apply")
    def dns_apply(body: DnsDocIn, ctx: Ctx = Depends(perm("policy.apply"))):
        reauth(ctx)
        try:
            r = _call({"op": "apply", "domain": "dns", "doc": body.doc, "author": ctx.username, "reason": body.reason or ""})
        except Problem:
            st.audit.write(ctx.username, "dns.exceptions.apply", "FAILURE", target="production", reason=(body.reason or "")[:200],
                           source_ip=ctx.ip, session=ctx.session_id)
            raise
        st.audit.write(ctx.username, "dns.exceptions.apply", "PENDING", target=f"tx:{r['tx']}",
                       reason=f"{len(r['changes'])} mudança(s); {body.reason or ''}"[:200], source_ip=ctx.ip, session=ctx.session_id)
        return {k: r[k] for k in ("tx", "deadline", "confirm_s", "changes")}
