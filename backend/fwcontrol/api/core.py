"""Shared API plumbing: problem+json (RFC 9457), auth/CSRF/RBAC dependencies, rate limiting, security headers."""
from __future__ import annotations

import hmac
import threading
import time
from typing import Optional

from fastapi import Depends, Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from .. import timeutil
from ..rbac import permissions_for

SESSION_COOKIE, CSRF_COOKIE = "fwc_session", "fwc_csrf"
REAUTH_WINDOW_S = 900


class Problem(Exception):
    def __init__(self, status: int, code: str, title: str, detail: str = "", extra: Optional[dict] = None):
        self.status, self.code, self.title, self.detail, self.extra = status, code, title, detail, extra or {}


def problem_response(p: Problem) -> JSONResponse:
    body = {"type": f"urn:fw-control:problem:{p.code.lower()}", "title": p.title, "status": p.status,
            "detail": p.detail, "code": p.code, **p.extra}
    headers = {"Retry-After": str(p.extra.get("retry_after", 60))} if p.status == 429 else None
    return JSONResponse(body, status_code=p.status, media_type="application/problem+json", headers=headers)


class RateLimiter:
    """Token buckets with LRU eviction (never a global reset — review #2)."""
    MAX_KEYS = 10000

    def __init__(self):
        from collections import OrderedDict
        self.b, self.lock = OrderedDict(), threading.Lock()

    def hit(self, key: str, capacity: int, per_seconds: float) -> bool:
        now = time.monotonic()
        with self.lock:
            tokens, ts = self.b.pop(key, (capacity, now))
            tokens = min(capacity, tokens + (now - ts) * capacity / per_seconds)
            ok = tokens >= 1
            self.b[key] = ((tokens - 1) if ok else tokens, now)
            while len(self.b) > self.MAX_KEYS:
                self.b.popitem(last=False)
            return ok


class SecurityHeaders(BaseHTTPMiddleware):
    def __init__(self, app, hsts: bool = False):
        super().__init__(app)
        self.hsts = hsts

    async def dispatch(self, request, call_next):
        resp = await call_next(request)
        h = resp.headers
        h["X-Content-Type-Options"] = "nosniff"
        h["Referrer-Policy"] = "no-referrer"
        h["X-Frame-Options"] = "DENY"
        h["Content-Security-Policy"] = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                                        "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), usb=(), payment=()"
        h["Cache-Control"] = "no-store"
        if self.hsts:   # only when real HTTPS is in front (RFC 6797)
            h["Strict-Transport-Security"] = "max-age=31536000"
        return resp


TRUSTED_PROXIES = {"127.0.0.1", "::1"}

from contextvars import ContextVar
# (client_ip_real, proxy_ip) da requisição em curso: a auditoria usa quando o chamador não passou o IP (D-03/D-04)
REQUEST_NET: ContextVar = ContextVar("fwc_request_net", default=None)


def _ip(v: str):
    import ipaddress
    try:
        return str(ipaddress.ip_address(v.strip()))
    except ValueError:
        return None


def proxy_ip(request: Request):
    """IP do proxy confiável (Caddy/nginx local) quando o IP real veio por X-Real-IP; senão None."""
    peer = (request.client.host if request.client else None) or ""
    if peer in TRUSTED_PROXIES and _ip(request.headers.get("x-real-ip", "")):
        return peer
    return None


def client_ip(request: Request) -> str:
    """Real client IP. uvicorn runs with --no-proxy-headers, so request.client is the TCP peer. X-Real-IP is honoured
    ONLY from the local nginx and only if it parses as an IP address (review #2)."""
    peer = (request.client.host if request.client else None) or "unknown"
    if peer in TRUSTED_PROXIES:
        xr = _ip(request.headers.get("x-real-ip", ""))
        if xr:
            return xr
    return _ip(peer) or "unknown"


class Ctx:
    """Resolved request context."""

    def __init__(self, sess, request: Request):
        self.sess = sess
        self.user = sess["user"]
        self.username = self.user["username"]
        self.roles = sess["roles"]
        self.perms = permissions_for(self.roles)
        self.ip = client_ip(request)
        self.proxy_ip = proxy_ip(request)
        self.session_id = sess["session_hash"][:12]


def make_deps(state):
    def current(request: Request) -> Ctx:
        token = request.cookies.get(SESSION_COOKIE)
        sess = state.identity.resolve(token)
        if not sess:
            raise Problem(401, "UNAUTHENTICATED", "Sessão ausente ou expirada")
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            hdr = request.headers.get("x-csrf-token", "")
            if not hdr or not hmac.compare_digest(hdr, sess["csrf"]):
                raise Problem(403, "CSRF", "Token CSRF ausente ou inválido")
        return Ctx(sess, request)

    def ready(ctx: Ctx = Depends(current)) -> Ctx:
        """Blocks everything except /auth/* until password change and (privileged) MFA enrollment are done."""
        info = state.identity.session_info(ctx.user, ctx.sess["mfa_ok"])
        if info["must_change_password"]:
            raise Problem(403, "PASSWORD_CHANGE_REQUIRED", "Troca de senha obrigatória")
        if info["mfa_enroll_required"]:
            raise Problem(403, "MFA_ENROLLMENT_REQUIRED", "Cadastro de MFA obrigatório para este papel")
        return ctx

    def perm(*needed):
        def dep(ctx: Ctx = Depends(ready)) -> Ctx:
            missing = [p for p in needed if p not in ctx.perms]
            if missing:
                raise Problem(403, "FORBIDDEN", "Permissão insuficiente", f"requer {', '.join(missing)}")
            return ctx
        return dep

    def reauth(ctx: Ctx) -> None:
        r = state.db.conn().execute("SELECT created_at, reauth_at FROM sessions WHERE id_hash=?",
                                    (ctx.sess["session_hash"],)).fetchone()
        ref = r["reauth_at"]   # explicit re-authentication only (review #8: no fallback to login time)
        if not ref or (timeutil.now() - timeutil.parse(ref)).total_seconds() > REAUTH_WINDOW_S:
            raise Problem(403, "REAUTH_REQUIRED", "Confirme sua senha para esta ação", "POST /api/v1/auth/reauth")

    return current, ready, perm, reauth
