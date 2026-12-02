"""Rotas e dois links (gate ROUTING_LINKS, owner 2026-12-02 — "não derruba a minha navegação e nenhum serviço").

GET  /api/v1/network/links          estado: documento confirmado, kernel (só proto 250), saúde medida, candidatos detectados
POST /api/v1/managed/routes/plan    valida e mostra os comandos `ip` exatos (não toca o host)
POST /api/v1/managed/routes/apply   routing.write + reautenticação; pendente com desfazer automático em 120 s
POST /api/v1/network/links/failover troca manual principal/reserva (só se o failover estiver ligado e confirmado)
Confirmar/desfazer: /api/v1/managed/confirm|rollback/{tx} (mesma barra global).
"""
from __future__ import annotations

import ipaddress
from typing import Optional

from fastapi import Depends
from pydantic import BaseModel, Field

from .core import Ctx, Problem
from .routes_managed import _call


class DocIn(BaseModel):
    doc: dict
    reason: Optional[str] = Field(None, max_length=200)


class FailoverIn(BaseModel):
    state: str = Field(..., regex="^(backup|primary)$")
    reason: str = Field(..., min_length=3, max_length=200)


def candidates(addrs, routes4) -> list:
    """Links prováveis, a partir do estado observado: a interface da rota padrão (principal) e enlaces ponto-a-ponto
    (/30, /31) fora de túneis/LAN (reserva). Só sugestão — o operador confirma."""
    out, n = [], 0
    dflt = next((r for r in routes4 or [] if r.get("dst") == "default" and r.get("gateway")), None)
    for i in addrs or []:
        name = i.get("ifname", "")
        if name.startswith(("lo", "tun", "tailscale", "wg", "docker", "veth")) or "." in name:
            continue
        for a in i.get("addr_info", []):
            if a.get("family") != "inet" or a.get("scope") != "global":
                continue
            net = ipaddress.ip_interface(f"{a['local']}/{a['prefixlen']}").network
            if dflt and dflt.get("dev") == name:
                gw, role, why = dflt["gateway"], "primary", "rota padrão atual (DHCP)"
            elif a["prefixlen"] in (30, 31):
                hosts = [str(h) for h in (net.hosts() if a["prefixlen"] == 30 else net)]
                gw = next((h for h in hosts if h != a["local"]), None)
                role, why = "backup", f"enlace ponto-a-ponto {net} (o outro lado é o gateway provável)"
            else:
                continue
            n += 1
            out.append({"id": f"wan{n}", "name": name, "iface": name, "gw": gw, "src": a["local"], "table": 200 + n,
                        "role": role, "why": why})
    out.sort(key=lambda c: c["role"] != "primary")
    for i, c in enumerate(out, 1):
        c["id"], c["table"] = f"wan{i}", 200 + i
    return out


def register(app, st, perm, reauth):
    o = st.observed

    @app.get("/api/v1/network/links")
    def links(ctx: Ctx = Depends(perm("routing.read"))):
        r = _call({"op": "routes_status"})
        return {"gate": "ROUTING_LINKS=AUTHORIZED (owner, 2026-12-02)", "active": r["active"], "failover": r["failover"],
                "kernel": r["kernel"], "problems": r["problems"], "confirm_s": r["confirm_s"],
                "health": o.data("links_health"), "health_at": o.collected_at("links_health"),
                "candidates": candidates(o.data("addresses"), o.data("routes4"))}

    @app.post("/api/v1/managed/routes/plan")
    def routes_plan(body: DocIn, ctx: Ctx = Depends(perm("routing.write"))):
        r = _call({"op": "plan", "domain": "routes", "doc": body.doc})
        return {k: r[k] for k in ("doc", "script", "changes", "warnings")}

    @app.post("/api/v1/managed/routes/apply")
    def routes_apply(body: DocIn, ctx: Ctx = Depends(perm("routing.write"))):
        reauth(ctx)
        try:
            r = _call({"op": "apply", "domain": "routes", "doc": body.doc, "author": ctx.username, "reason": body.reason or ""})
        except Problem:
            st.audit.write(ctx.username, "routing.managed.apply", "FAILURE", target="production", reason=(body.reason or "")[:200],
                           source_ip=ctx.ip, session=ctx.session_id)
            raise
        st.audit.write(ctx.username, "routing.managed.apply", "PENDING", target=f"tx:{r['tx']}",
                       reason=f"{len(r['changes'])} mudança(s); {body.reason or ''}"[:200], source_ip=ctx.ip, session=ctx.session_id)
        return {k: r[k] for k in ("tx", "deadline", "confirm_s", "changes")}

    @app.post("/api/v1/network/links/failover")
    def links_failover(body: FailoverIn, ctx: Ctx = Depends(perm("routing.write"))):
        reauth(ctx)
        r = _call({"op": "failover", "state": body.state, "author": ctx.username})
        st.audit.write(ctx.username, "routing.failover.manual", "SUCCESS", target=body.state, reason=body.reason,
                       source_ip=ctx.ip, session=ctx.session_id)
        return r
