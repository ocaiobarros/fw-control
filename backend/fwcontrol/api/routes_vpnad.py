"""API da VPN infra-ad (login AD). Leitura do observado + ÚNICA escrita autorizada: desconectar sessão (7506, reauth, auditada)."""
from __future__ import annotations

import os
import time
from typing import Optional

from fastapi import Depends
from fastapi.responses import PlainTextResponse, Response
from pydantic import BaseModel, Field, SecretStr

from .. import vpn_ad
from .core import Ctx, Problem

PROFILE = "/etc/fw-control/vpn-ad/InfraMais-VPN-AD.ovpn"


class LdapConfigIn(BaseModel):
    server: str = Field(..., max_length=300)
    base: str = Field(..., max_length=600)
    group_dn: str = Field(..., max_length=600)
    bind_user: str = Field(..., max_length=260)


class LdapPasswordIn(BaseModel):
    password: SecretStr = Field(..., max_length=256)


class DisconnectIn(BaseModel):
    reason: str = Field(..., min_length=3, max_length=200)


def register(app, st, perm, reauth):
    o = st.observed

    @app.get("/api/v1/vpn/ad")
    def vpn_ad_view(ctx: Ctx = Depends(perm("vpn.read"))):
        status = o.data("openvpn_ad_status")
        server = o.data("openvpn_ad_server")
        members = o.data("vpn_ad_members") or {"state": "NOT_OBSERVED", "items": []}
        names = {m["user"]: m.get("display_name") for m in members.get("items", [])}
        connected = None
        if status is not None:
            connected = [{**c, "user": (c.get("common_name") or "").lower(), "display_name": names.get((c.get("common_name") or "").lower())}
                         for c in status.get("clients", [])]
        dup = any(d["name"] == "duplicate-cn" for d in (server or {}).get("directives", [])) if server else None
        return {"source": "OBSERVED", "instance": "infra-ad", "unit_state": (o.data("services") or {}).get("openvpn-server@infra-ad.service"),
                "collected_at": o.collected_at("openvpn_ad_status"), "server": server, "connected": connected, "members": members,
                "duplicate_login_policy": None if dup is None else ("permitir sessões simultâneas (duplicate-cn)" if dup else "nova sessão derruba a anterior (padrão)"),
                "profile_available": os.path.exists(PROFILE), "totp": "FASE_2", "disconnect_enabled": True,
                "how_to": {"grant": "AD: adicionar o usuário ao grupo GG_VPN_Usuarios (OU=Grupos).",
                           "revoke": "AD: desativar a conta ou remover do grupo GG_VPN_Usuarios; para cortar já, use Desconectar.",
                           "rollback": "systemctl disable --now openvpn-server@infra-ad"}}

    def _ldap(req):
        from ..ldap_helper import client
        try:
            return client(req)
        except (OSError, ValueError) as e:
            raise Problem(503, "LDAP_HELPER_UNAVAILABLE", "Helper LDAP indisponível", type(e).__name__)

    @app.get("/api/v1/vpn/ad/ldap")
    def ldap_config(ctx: Ctx = Depends(perm("vpn.read"))):
        r = _ldap({"op": "get_config"})   # nunca contém a senha: só "presente" e a data
        login = {"server": "ldaps://dc01-inframais.ad.grupoinframais.com.br", "base": "DC=ad,DC=grupoinframais,DC=com,DC=br",
                 "group_dn": "CN=GG_VPN_Usuarios,OU=Grupos,DC=ad,DC=grupoinframais,DC=com,DC=br"}
        cfg = r.get("config") or {}
        diverges = [k for k in login if (cfg.get(k) or "").replace(":636", "") != login[k]]
        return {**r, "login_script_values": login, "panel_only_fields_diverge": diverges,
                "scope_note": "Servidor, base e grupo desta tela valem para o PAINEL (lista de liberados/teste). O login da VPN usa os valores fixos "
                              "do script auth-infra-ad.sh, que não foi alterado (a VPN em produção não é tocada)."}

    @app.put("/api/v1/vpn/ad/ldap/config")
    def ldap_set_config(body: LdapConfigIn, ctx: Ctx = Depends(perm("vpn.write"))):
        reauth(ctx)
        r = _ldap({"op": "set_config", "config": body.dict()})
        st.audit.write(ctx.username, "vpn.ad.ldap.config", "SUCCESS" if r.get("ok") else "FAILURE", target="ldap.json",
                       after=r.get("config"), source_ip=ctx.ip, session=ctx.session_id)
        if not r.get("ok"):
            raise Problem(422, "VALIDATION", r.get("error") or "configuração inválida")
        return r

    @app.put("/api/v1/vpn/ad/ldap/password")
    def ldap_set_password(body: LdapPasswordIn, ctx: Ctx = Depends(perm("vpn.write"))):
        reauth(ctx)
        r = _ldap({"op": "set_password", "password": body.password.get_secret_value()})
        res = {k: r.get(k) for k in ("ok", "state", "ad_code", "ad_reason", "replaced", "set_at")}   # nada além do resultado
        st.audit.write(ctx.username, "vpn.ad.ldap.password", "SUCCESS" if r.get("ok") else "FAILURE", target="svc-vpn-ldap.senha",
                       reason=f"state={res['state']}" + (f" data={res['ad_code']}" if res.get("ad_code") else ""), source_ip=ctx.ip, session=ctx.session_id)
        if not r.get("ok"):
            raise Problem(422, res["state"] or "LDAP_ERROR", "Senha não gravada: o bind de teste falhou" if res.get("state") != "INVALID_INPUT" else "Senha inválida",
                          f"{res['state']}{' data ' + res['ad_code'] if res.get('ad_code') else ''}{' (' + res['ad_reason'] + ')' if res.get('ad_reason') else ''}; a senha atual foi mantida")
        return res

    @app.post("/api/v1/vpn/ad/ldap/test")
    def ldap_test(ctx: Ctx = Depends(perm("vpn.read"))):
        r = _ldap({"op": "test"})
        r.pop("items", None)
        return r

    @app.get("/api/v1/vpn/ad/history")
    def vpn_ad_history(user: Optional[str] = None, since_hours: int = 72, limit: int = 500, ctx: Ctx = Depends(perm("vpn.read"))):
        if user and not vpn_ad.USER_RE.match(user):
            raise Problem(422, "VALIDATION", "usuário inválido")
        since = int((time.time() - max(1, min(since_hours, 24 * 90)) * 3600) * 1e6)
        evs = vpn_ad.read_events(st.settings.observed_dir, since_us=since, user=user)
        return {"events": list(reversed(evs))[: max(1, min(limit, 2000))], "sessions": vpn_ad.sessions(evs)[:500]}

    @app.get("/api/v1/vpn/ad/report.csv")
    def vpn_ad_report(user: Optional[str] = None, from_hours: int = 24 * 30, ctx: Ctx = Depends(perm("vpn.read"))):
        if user and not vpn_ad.USER_RE.match(user):
            raise Problem(422, "VALIDATION", "usuário inválido")
        since = int((time.time() - max(1, min(from_hours, 24 * 365)) * 3600) * 1e6)
        sess = vpn_ad.sessions(vpn_ad.read_events(st.settings.observed_dir, since_us=since, user=user))
        st.audit.write(ctx.username, "vpn.ad.report", "SUCCESS", target=user or "*", source_ip=ctx.ip, session=ctx.session_id)
        return PlainTextResponse(vpn_ad.to_csv(sess), media_type="text/csv",
                                 headers={"Content-Disposition": f'attachment; filename="vpn-ad-{user or "todos"}.csv"'})

    @app.get("/api/v1/vpn/ad/profile")
    def vpn_ad_profile(ctx: Ctx = Depends(perm("vpn.write"))):
        if not os.path.exists(PROFILE):
            raise Problem(404, "NOT_AVAILABLE", "Perfil único ainda não publicado")
        with open(PROFILE, "rb") as f:
            data = f.read()
        st.audit.write(ctx.username, "vpn.ad.profile.download", "SUCCESS", source_ip=ctx.ip, session=ctx.session_id)
        return Response(data, media_type="application/x-openvpn-profile",
                        headers={"Content-Disposition": 'attachment; filename="InfraMais-VPN-AD.ovpn"', "Cache-Control": "no-store"})

    @app.post("/api/v1/vpn/ad/sessions/{user}/disconnect")
    def vpn_ad_disconnect(user: str, body: DisconnectIn, ctx: Ctx = Depends(perm("vpn.write"))):
        reauth(ctx)
        u = user.lower()
        if not vpn_ad.USER_RE.match(u):
            raise Problem(422, "VALIDATION", "usuário inválido")
        try:
            r = vpn_ad.disconnect(u)
        except OSError as e:
            st.audit.write(ctx.username, "vpn.ad.disconnect", "FAILURE", target=u, reason=body.reason, source_ip=ctx.ip, session=ctx.session_id)
            raise Problem(503, "MGMT_UNAVAILABLE", "Gerência da VPN com Active Directory indisponível", str(e)[:120])
        st.audit.write(ctx.username, "vpn.ad.disconnect", "SUCCESS" if r["ok"] else "FAILURE", target=u, reason=body.reason,
                       source_ip=ctx.ip, session=ctx.session_id)
        if not r["ok"]:
            raise Problem(404, "NOT_CONNECTED", "Usuário não está conectado na VPN com Active Directory", r["response"])
        return {"disconnected": u, "response": r["response"]}
