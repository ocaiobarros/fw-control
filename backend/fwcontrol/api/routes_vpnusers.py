"""VPN por certificado (openvpn-server@infra): listar, criar, revogar e baixar o .ovpn — via fw-control-vpn-pki-helper.

Gate VPN_CLIENT_LIFECYCLE autorizado pelo owner em 2026-11-23. Escritas exigem vpn.write + reautenticação recente e são
auditadas (sem o conteúdo do perfil). O .ovpn (com chave privada) só trafega na resposta do download, com no-store.
"""
from __future__ import annotations

import re
from typing import Optional

from fastapi import Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .. import vpn_pki_helper
from .core import Ctx, Problem

NAME_RE = re.compile(r"^(InfraMais-)?[A-Za-z0-9._-]{2,40}$")


class CreateIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=50)
    reason: Optional[str] = Field(None, max_length=200)


class RevokeIn(BaseModel):
    reason: str = Field(..., min_length=3, max_length=200)


def _call(req: dict) -> dict:
    try:
        r = vpn_pki_helper.client(req)
    except (OSError, ValueError) as e:
        raise Problem(503, "PKI_HELPER_UNAVAILABLE", "Serviço de certificados da VPN indisponível", str(e)[:120])
    if not r.get("ok"):
        code = 422 if r.get("kind") == "VALIDATION" else 500
        raise Problem(code, "VPN_PKI_" + (r.get("kind") or "ERROR"), r.get("error") or "falha")
    return r


def _name(name: str) -> str:
    if not NAME_RE.match(name or ""):
        raise Problem(422, "VALIDATION", "Nome inválido: use letras, números, ponto, hífen ou _ (2 a 40)")
    return name


def register(app, st, perm, reauth):
    @app.get("/api/v1/vpn/users")
    def vpn_users(ctx: Ctx = Depends(perm("vpn.read"))):
        r = _call({"op": "list"})
        return {"source": "OBSERVED", "users": r["users"], "prefix": r.get("prefix"), "remotes": r.get("remotes"),
                "procedure": "mooo-vpn (easy-rsa 3, PKI /etc/openvpn/infra-pki) — o mesmo usado pelo painel antigo",
                "gate": "VPN_CLIENT_LIFECYCLE=AUTHORIZED (owner, 2026-11-23)"}

    @app.post("/api/v1/vpn/users")
    def vpn_user_create(body: CreateIn, ctx: Ctx = Depends(perm("vpn.write"))):
        reauth(ctx)
        name = _name(body.name.strip())
        try:
            r = _call({"op": "create", "name": name, "author": ctx.username})
        except Problem:
            st.audit.write(ctx.username, "vpn.user.create", "FAILURE", target=name, reason=body.reason, source_ip=ctx.ip, session=ctx.session_id)
            raise
        st.audit.write(ctx.username, "vpn.user.create", "SUCCESS", target=r["cn"], reason=body.reason, source_ip=ctx.ip, session=ctx.session_id)
        return {"created": r["cn"]}

    @app.post("/api/v1/vpn/users/{name}/revoke")
    def vpn_user_revoke(name: str, body: RevokeIn, ctx: Ctx = Depends(perm("vpn.write"))):
        reauth(ctx)
        name = _name(name)
        try:
            r = _call({"op": "revoke", "name": name, "author": ctx.username})
        except Problem:
            st.audit.write(ctx.username, "vpn.user.revoke", "FAILURE", target=name, reason=body.reason, source_ip=ctx.ip, session=ctx.session_id)
            raise
        st.audit.write(ctx.username, "vpn.user.revoke", "SUCCESS", target=r["cn"], reason=body.reason, source_ip=ctx.ip, session=ctx.session_id)
        return {"revoked": r["cn"], "still_listed_connected": r.get("still_listed_connected")}

    @app.post("/api/v1/vpn/users/{name}/profile")
    def vpn_user_profile(name: str, ctx: Ctx = Depends(perm("vpn.write"))):
        reauth(ctx)                     # o arquivo contém a chave privada do usuário
        name = _name(name)
        r = _call({"op": "profile", "name": name, "author": ctx.username})
        st.audit.write(ctx.username, "vpn.user.profile.download", "SUCCESS", target=r["cn"], source_ip=ctx.ip, session=ctx.session_id)
        return Response(r["ovpn"].encode(), media_type="application/x-openvpn-profile",
                        headers={"Content-Disposition": f'attachment; filename="{r["cn"]}.ovpn"', "Cache-Control": "no-store"})
