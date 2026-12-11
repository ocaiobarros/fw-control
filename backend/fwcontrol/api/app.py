"""fw-control-api — FastAPI application factory. Binds to 127.0.0.1 only (see packaging/systemd)."""
from __future__ import annotations

import os
from typing import List, Optional

from fastapi import Depends, FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, Field, validator
from starlette.exceptions import HTTPException as StarletteHTTPException

from .. import __version__, gate, timeutil
from ..rbac import LEVEL, ORDER, ROLES, can_grant, can_manage, permissions_for
from ..security import AuthError, verify_password
from ..settings import Settings, get_settings
from .core import (CSRF_COOKIE, SESSION_COOKIE, Ctx, Problem, SecurityHeaders, client_ip, make_deps,
                   problem_response)
from .state import State


class LoginIn(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=256)
    totp_code: Optional[str] = Field(None, max_length=10)
    recovery_code: Optional[str] = Field(None, max_length=32)


class PasswordIn(BaseModel):
    current_password: str = Field(..., max_length=256)
    new_password: str = Field(..., max_length=256)


class CodeIn(BaseModel):
    code: str = Field(..., max_length=10)


class ReauthIn(BaseModel):
    password: str = Field(..., max_length=256)
    totp_code: Optional[str] = Field(None, max_length=10)


def _expiry(v):
    if v in (None, ""):
        return v
    timeutil.parse_any(v)   # strict RFC 3339; raises -> 422 (review #9)
    return v


class UserIn(BaseModel):
    username: str = Field(..., regex=r"^[A-Za-z0-9._-]{3,64}\Z")
    display_name: str = Field("", max_length=128)
    password: str = Field(..., max_length=256)
    roles: List[str] = Field(..., max_items=8)
    expires_at: Optional[str] = None
    _e = validator("expires_at", allow_reuse=True)(_expiry)


class UserPatch(BaseModel):
    display_name: Optional[str] = Field(None, max_length=128)
    roles: Optional[List[str]] = Field(None, max_items=8)
    disabled: Optional[bool] = None
    expires_at: Optional[str] = None
    _e = validator("expires_at", allow_reuse=True)(_expiry)


class ResetIn(BaseModel):
    new_password: str = Field(..., max_length=256)


def create_app(settings: Optional[Settings] = None) -> FastAPI:
    s = settings or get_settings()
    st = State(s)
    app = FastAPI(title="FIREWALL CONTROL API", version=__version__, docs_url="/api/v1/docs",
                  openapi_url="/api/v1/openapi.json", redoc_url=None)
    app.state.fwc = st
    app.add_middleware(SecurityHeaders, hsts=os.environ.get("FWC_HSTS") == "1")
    current, ready, perm, reauth = make_deps(st)

    # ------------------------------------------------------------------ errors (RFC 9457)
    @app.exception_handler(Problem)
    async def _p(_, e: Problem):
        return problem_response(e)

    @app.exception_handler(AuthError)
    async def _a(_, e: AuthError):
        return problem_response(Problem(e.status, e.code, str(e)))

    @app.exception_handler(RequestValidationError)
    async def _v(_, e: RequestValidationError):
        return problem_response(Problem(422, "VALIDATION", "Dados inválidos", extra={"errors": e.errors()}))

    @app.exception_handler(StarletteHTTPException)
    async def _h(_, e):
        return problem_response(Problem(e.status_code, "HTTP_ERROR", str(e.detail)))

    from ..security import KdfBusy

    @app.exception_handler(KdfBusy)
    async def _k(_, e):
        return problem_response(Problem(503, "BUSY", "Servidor ocupado; tente novamente", extra={"retry_after": 5}))

    @app.exception_handler(gate.AdoptionNotAuthorized)
    async def _g(_, e):
        return problem_response(Problem(403, gate.GATE_STATE, "Adoção não autorizada", str(e)))

    @app.middleware("http")
    async def rate_limit(request: Request, call_next):
        ip = client_ip(request)
        from .core import REQUEST_NET, proxy_ip as _pip
        REQUEST_NET.set((ip, _pip(request)))
        if request.url.path.startswith(("/api/v1/auth/login", "/api/v1/auth/reauth")):
            # per-IP bucket + global bucket: behind the SSH tunnel every client is 127.0.0.1, so the per-account lockout
            # (security.Identity) is the main brute-force control; the global bucket caps total KDF load.
            if not st.limiter.hit(f"login:{ip}", 10, 60) or not st.limiter.hit("login:*", 60, 60):
                return problem_response(Problem(429, "RATE_LIMITED", "Muitas tentativas de login", extra={"retry_after": 60}))
        elif not st.limiter.hit(f"api:{ip}", 600, 60):
            return problem_response(Problem(429, "RATE_LIMITED", "Muitas requisições", extra={"retry_after": 10}))
        return await call_next(request)

    def set_cookies(resp: Response, token: str, csrf: str):
        kw = dict(secure=s.secure_cookies, samesite="strict", path="/")
        resp.set_cookie(SESSION_COOKIE, token, httponly=True, max_age=s.session_abs_s, **kw)
        resp.set_cookie(CSRF_COOKIE, csrf, httponly=False, max_age=s.session_abs_s, **kw)

    # ------------------------------------------------------------------ auth
    @app.post("/api/v1/auth/login")
    def login(body: LoginIn, request: Request, response: Response):
        token, csrf, info = st.identity.login(body.username, body.password, body.totp_code, body.recovery_code,
                                              client_ip(request), request.headers.get("user-agent"))
        set_cookies(response, token, csrf)
        return {"user": {**info, "mode": gate.PRODUCT_MODE, "gate": gate.GATE_STATE}, "csrf": csrf}

    @app.post("/api/v1/auth/logout")
    def logout(request: Request, response: Response, ctx: Ctx = Depends(current)):
        st.identity.logout(request.cookies.get(SESSION_COOKIE), ctx.username)
        response.delete_cookie(SESSION_COOKIE, path="/")
        response.delete_cookie(CSRF_COOKIE, path="/")
        return {"ok": True}

    @app.get("/api/v1/auth/me")
    def me(ctx: Ctx = Depends(current)):
        info = st.identity.session_info(ctx.user, ctx.sess["mfa_ok"])
        return {**info, "permissions": sorted(ctx.perms), "mode": gate.PRODUCT_MODE, "gate": gate.GATE_STATE,
                "client_ip": ctx.ip}

    @app.post("/api/v1/auth/password")
    def change_password(body: PasswordIn, ctx: Ctx = Depends(current)):
        if not verify_password(ctx.user["password_hash"], body.current_password):
            st.audit.write(ctx.username, "user.password.change", "FAILURE", reason="senha atual incorreta", source_ip=ctx.ip)
            raise Problem(403, "INVALID_CREDENTIALS", "Senha atual incorreta")
        st.identity.set_password(ctx.user["id"], body.new_password, ctx.username, ctx.sess["session_hash"], ctx.ip)
        return {"ok": True}

    @app.post("/api/v1/auth/reauth")
    def do_reauth(body: ReauthIn, ctx: Ctx = Depends(current)):
        ok = verify_password(ctx.user["password_hash"], body.password)
        if ok and ctx.user["totp_enabled"]:   # second factor is MANDATORY when enrolled (review #3)
            ok = bool(body.totp_code) and st.identity._check_totp(ctx.user, body.totp_code)
        st.audit.write(ctx.username, "auth.reauth", "SUCCESS" if ok else "FAILURE", source_ip=ctx.ip, session=ctx.session_id)
        if not ok:
            raise Problem(403, "INVALID_CREDENTIALS", "Reautenticação falhou")
        st.db.conn().execute("UPDATE sessions SET reauth_at=? WHERE id_hash=?", (timeutil.iso(), ctx.sess["session_hash"]))
        return {"ok": True, "valid_for_s": 900}

    @app.post("/api/v1/auth/mfa/enroll")
    def mfa_enroll(ctx: Ctx = Depends(current)):
        return st.identity.totp_begin(ctx.user["id"])

    @app.post("/api/v1/auth/mfa/confirm")
    def mfa_confirm(body: CodeIn, ctx: Ctx = Depends(current)):
        return {"recovery_codes": st.identity.totp_confirm(ctx.user["id"], body.code, ctx.username, ctx.sess["session_hash"])}

    # ------------------------------------------------------------------ users / roles (v4 §79-85)
    def _user_view(u):
        return {"id": u["id"], "username": u["username"], "display_name": u["display_name"], "roles": st.identity.roles(u["id"]),
                "disabled": bool(u["disabled"]), "expires_at": u["expires_at"], "mfa_enrolled": bool(u["totp_enabled"]),
                "must_change_password": bool(u["must_change_password"]), "break_glass": bool(u["is_break_glass"]),
                "created_at": u["created_at"], "updated_at": u["updated_at"]}

    def _target(uid, ctx: Ctx):
        u = st.identity.get_user(uid)
        if not u:
            raise Problem(404, "NOT_FOUND", "Usuário inexistente")
        if u["id"] != ctx.user["id"] and not can_manage(ctx.roles, st.identity.roles(uid)):
            raise Problem(403, "HIERARCHY", "Só é possível gerenciar usuários de nível inferior ao seu")
        return u

    def _super_admins_left(excluding):
        return st.db.conn().execute("SELECT count(*) FROM users u JOIN user_roles r ON r.user_id=u.id WHERE r.role='SUPER_ADMIN' "
                                    "AND u.disabled=0 AND u.id<>?", (excluding,)).fetchone()[0]

    @app.get("/api/v1/roles")
    def roles(ctx: Ctx = Depends(perm("users.read"))):
        return {"roles": {r: sorted(p) for r, p in ROLES.items()}, "order": ORDER, "levels": LEVEL}

    @app.get("/api/v1/users")
    def users(ctx: Ctx = Depends(perm("users.read"))):
        return {"items": [_user_view(u) for u in st.db.conn().execute("SELECT * FROM users ORDER BY username")]}

    @app.post("/api/v1/users", status_code=201)
    def create_user(body: UserIn, ctx: Ctx = Depends(perm("users.write"))):
        reauth(ctx)
        if not can_grant(ctx.roles, body.roles):
            raise Problem(403, "HIERARCHY", "Não é permitido conceder papel de nível igual/superior ou permissões que você não possui")
        uid = st.identity.create_user(body.username, body.password, body.roles, body.display_name, True, ctx.username)
        if body.expires_at:
            st.db.conn().execute("UPDATE users SET expires_at=? WHERE id=?", (body.expires_at, uid))
        return _user_view(st.identity.get_user(uid))

    @app.patch("/api/v1/users/{uid}")
    def patch_user(uid: str, body: UserPatch, ctx: Ctx = Depends(perm("users.write"))):
        reauth(ctx)
        u = _target(uid, ctx)
        before = _user_view(u)
        with st.db.tx() as c:
            if body.roles is not None:
                if u["id"] == ctx.user["id"]:
                    raise Problem(403, "SELF_ROLE_CHANGE", "Não é permitido alterar os próprios papéis")
                if not can_grant(ctx.roles, body.roles) or not body.roles or any(r not in ROLES for r in body.roles):
                    raise Problem(403, "HIERARCHY", "Papéis não concedíveis")
                if "SUPER_ADMIN" in before["roles"] and "SUPER_ADMIN" not in body.roles and _super_admins_left(uid) == 0:
                    raise Problem(409, "LAST_SUPER_ADMIN", "Não é permitido rebaixar o último SUPER_ADMIN")
                c.execute("DELETE FROM user_roles WHERE user_id=?", (uid,))
                c.executemany("INSERT INTO user_roles VALUES (?,?)", [(uid, r) for r in sorted(set(body.roles))])
            if body.disabled is not None:
                if body.disabled and "SUPER_ADMIN" in before["roles"] and _super_admins_left(uid) == 0:
                    raise Problem(409, "LAST_SUPER_ADMIN", "Não é permitido suspender o último SUPER_ADMIN")
                c.execute("UPDATE users SET disabled=? WHERE id=?", (int(body.disabled), uid))
                if body.disabled:
                    c.execute("UPDATE sessions SET revoked=1 WHERE user_id=?", (uid,))
            if body.display_name is not None:
                c.execute("UPDATE users SET display_name=? WHERE id=?", (body.display_name, uid))
            if body.expires_at is not None:
                c.execute("UPDATE users SET expires_at=? WHERE id=?", (body.expires_at or None, uid))
            c.execute("UPDATE users SET updated_at=? WHERE id=?", (timeutil.iso(), uid))
        after = _user_view(st.identity.get_user(uid))
        st.audit.write(ctx.username, "user.update", "SUCCESS", target=u["username"], before=before, after=after, source_ip=ctx.ip)
        return after

    @app.post("/api/v1/users/{uid}/reset-password")
    def reset_pw(uid: str, body: ResetIn, ctx: Ctx = Depends(perm("users.write"))):
        reauth(ctx)
        if uid == ctx.user["id"]:   # own password only via /auth/password with the current password (review #8)
            raise Problem(403, "SELF_RESET", "Use a troca de senha com a senha atual")
        u = _target(uid, ctx)
        st.identity.set_password(uid, body.new_password, ctx.username, None, ctx.ip)
        st.db.conn().execute("UPDATE users SET must_change_password=1 WHERE id=?", (uid,))
        return {"ok": True, "must_change_password": True, "user": u["username"]}

    @app.post("/api/v1/users/{uid}/revoke-sessions")
    def revoke(uid: str, ctx: Ctx = Depends(perm("users.write"))):
        reauth(ctx)
        u = _target(uid, ctx)
        n = st.db.conn().execute("UPDATE sessions SET revoked=1 WHERE user_id=? AND revoked=0", (uid,)).rowcount
        st.audit.write(ctx.username, "user.sessions.revoke", "SUCCESS", target=u["username"], after={"revoked": n}, source_ip=ctx.ip)
        return {"revoked": n}

    @app.delete("/api/v1/users/{uid}")
    def delete_user(uid: str, ctx: Ctx = Depends(perm("users.write"))):
        reauth(ctx)
        u = _target(uid, ctx)
        if u["id"] == ctx.user["id"]:
            raise Problem(403, "SELF_DELETE", "Não é permitido remover a própria conta")
        if u["is_break_glass"]:
            raise Problem(409, "BREAK_GLASS", "A conta break-glass não pode ser removida pela UI")
        if "SUPER_ADMIN" in st.identity.roles(uid) and _super_admins_left(uid) == 0:
            raise Problem(409, "LAST_SUPER_ADMIN", "Não é permitido remover o último SUPER_ADMIN")
        before = _user_view(u)
        st.db.conn().execute("DELETE FROM users WHERE id=?", (uid,))
        st.audit.write(ctx.username, "user.delete", "SUCCESS", target=u["username"], before=before, source_ip=ctx.ip)
        return {"ok": True}

    # ------------------------------------------------------------------ audit
    @app.get("/api/v1/audit")
    def audit(limit: int = 100, offset: int = 0, actor: Optional[str] = None, action: Optional[str] = None,
              result: Optional[str] = None, source_ip: Optional[str] = None, ctx: Ctx = Depends(perm("audit.read"))):
        limit = max(1, min(limit, 500))
        where, args = [], []
        for col, val in (("actor", actor), ("action", action), ("result", result), ("source_ip", source_ip)):
            if val:
                where.append(f"{col} LIKE ?")
                args.append(val.replace("%", "") + "%")
        w = ("WHERE " + " AND ".join(where)) if where else ""
        c = st.db.conn()
        total = c.execute(f"SELECT count(*) FROM audit {w}", args).fetchone()[0]
        rows = c.execute(f"SELECT id,ts,actor,source_ip,proxy_ip,session,action,target,before,after,result,reason,approver FROM audit {w} "
                         f"ORDER BY id DESC LIMIT ? OFFSET ?", args + [limit, max(0, offset)])
        return {"total": total, "items": [dict(r) for r in rows]}

    @app.get("/api/v1/audit/verify")
    def audit_verify(ctx: Ctx = Depends(perm("audit.read"))):
        return {**st.audit.verify(), "note": "evidência de adulteração (hash chain); não garante imutabilidade"}

    # ------------------------------------------------------------------ system
    @app.get("/api/v1/system/info")
    def info(ctx: Ctx = Depends(ready)):
        return {"product": "FIREWALL CONTROL", "version": __version__, "mode": gate.PRODUCT_MODE, "gate": gate.GATE_STATE,
                "gates": gate.GATES, "networking_gates": gate.NETWORK_GATES, "gate_catalog": gate.gate_catalog(), "site_id": s.site_id, "node_id": s.node_id,
                "hostname": os.uname().nodename, "licensing": "NONE (produto local, sem licenciamento)"}

    from .routes_data import register as reg_data
    from .routes_config import register as reg_config
    reg_data(app, st, ready, perm)
    reg_config(app, st, ready, perm, reauth)
    from .routes_vpnad import register as reg_vpnad
    reg_vpnad(app, st, perm, reauth)
    from .routes_vpnusers import register as reg_vpnusers
    reg_vpnusers(app, st, perm, reauth)
    from .routes_baseline import register as reg_baseline
    reg_baseline(app, st, perm, reauth)
    from .routes_versions import register as reg_versions
    reg_versions(app, st, perm)
    from .routes_managed import register as reg_managed
    reg_managed(app, st, perm, reauth)
    from .routes_links import register as reg_links
    reg_links(app, st, perm, reauth)
    from .routes_dns import register as reg_dns
    reg_dns(app, st, perm, reauth)

    # Optional: serve the built SPA from the API process (single loopback listener, no nginx) — FWC_UI_DIR
    ui = os.environ.get("FWC_UI_DIR")
    if ui and os.path.isdir(ui):
        from fastapi.responses import FileResponse
        from fastapi.staticfiles import StaticFiles
        app.mount("/assets", StaticFiles(directory=os.path.join(ui, "assets")), name="assets")
        index = os.path.join(ui, "index.html")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            if path.startswith("api/"):
                raise Problem(404, "NOT_FOUND", "Rota inexistente")
            f = os.path.realpath(os.path.join(ui, path))
            if path and f.startswith(os.path.realpath(ui) + os.sep) and os.path.isfile(f):
                return FileResponse(f)
            return FileResponse(index)
    return app


def app_factory():
    return create_app()
