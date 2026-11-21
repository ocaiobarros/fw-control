// Fetch wrapper for API v1.
// - Session lives in the HttpOnly cookie `fwc_session`; nothing is ever written to localStorage.
// - Mutating requests send `X-CSRF-Token` = cookie `fwc_csrf` (double-submit).
// - Errors are RFC 9457 problem+json, surfaced as a typed ApiError.

import type { ProblemDetails } from './types';

export const API_BASE = '/api/v1';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly type: string;

  constructor(status: number, code: string, title: string, detail: string, type = 'about:blank') {
    super(`${code}: ${detail || title}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.title = title;
    this.detail = detail;
    this.type = type;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

/* ---------------------------------------------------------------- navigation hook
 * The client lives outside React; the router registers a navigate function at startup. */
type NavigateFn = (path: string) => void;
let navigateFn: NavigateFn | null = null;

export function setNavigator(fn: NavigateFn | null): void {
  navigateFn = fn;
}

function go(path: string): void {
  if (typeof window !== 'undefined' && window.location.pathname === path) return;
  if (navigateFn) navigateFn(path);
  else if (typeof window !== 'undefined') window.location.assign(path);
}

/* ---------------------------------------------------------------- re-auth hook
 * Sensitive actions may answer 403 REAUTH_REQUIRED. The UI registers a handler that asks for the
 * password, POSTs /auth/reauth itself and resolves true on success; the original request is then
 * retried exactly once. */
type ReauthFn = () => Promise<boolean>;
let reauthFn: ReauthFn | null = null;

export function setReauthHandler(fn: ReauthFn | null): void {
  reauthFn = fn;
}

/* ---------------------------------------------------------------- CSRF */
// In-memory fallback only (the login response also returns the token). Never persisted.
let csrfMemory: string | null = null;

export function rememberCsrf(token: string | null | undefined): void {
  csrfMemory = token || null;
}

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie ? document.cookie.split(';') : [];
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

function csrfToken(): string | null {
  return readCookie('fwc_csrf') ?? csrfMemory;
}

/* ---------------------------------------------------------------- request */
export interface RequestOptions {
  signal?: AbortSignal;
  /** Do not redirect on 401/403-gate codes (used by the session probe and the auth screens). */
  noRedirect?: boolean;
  /** Internal: set on the single retry after a successful re-authentication. */
  reauthRetried?: boolean;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function parseError(res: Response): Promise<ApiError> {
  const ctype = res.headers.get('content-type') || '';
  let body: ProblemDetails & { detail?: unknown } = {};
  if (ctype.includes('json')) {
    try {
      body = (await res.json()) as ProblemDetails & { detail?: unknown };
    } catch {
      body = {};
    }
  }
  let detail = '';
  if (typeof body.detail === 'string') detail = body.detail;
  else if (Array.isArray(body.detail)) {
    // FastAPI 422 validation errors: [{loc, msg, type}]
    detail = (body.detail as unknown[])
      .map((d) => {
        if (d && typeof d === 'object') {
          const o = d as { loc?: unknown[]; msg?: string };
          const loc = Array.isArray(o.loc) ? o.loc.join('.') : '';
          return loc ? `${loc}: ${o.msg ?? ''}` : String(o.msg ?? '');
        }
        return String(d);
      })
      .join('; ');
  } else if (body.detail && typeof body.detail === 'object') {
    detail = JSON.stringify(body.detail);
  }
  const code = body.code || (res.status === 429 ? 'RATE_LIMITED' : `HTTP_${res.status}`);
  const title = body.title || res.statusText || 'Erro';
  return new ApiError(res.status, code, title, detail, body.type);
}

export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  opts: RequestOptions = {},
): Promise<T> {
  const m = method.toUpperCase();
  const headers: Record<string, string> = { Accept: 'application/json, application/problem+json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (!SAFE_METHODS.has(m)) {
    const token = csrfToken();
    if (token) headers['X-CSRF-Token'] = token;
  }

  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      method: m,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: opts.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK_ERROR', 'Falha de rede', 'Não foi possível contactar a API.');
  }

  if (!res.ok) {
    const err = await parseError(res);
    if (res.status === 403 && err.code === 'REAUTH_REQUIRED' && !opts.reauthRetried && reauthFn) {
      const ok = await reauthFn();
      if (ok) return request<T>(method, path, body, { ...opts, reauthRetried: true });
      throw err;
    }
    if (!opts.noRedirect) {
      if (res.status === 401 && !path.startsWith('/auth/login')) {
        const here = typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/';
        const next = here.startsWith('/login') ? '/' : here;
        go(`/login?next=${encodeURIComponent(next)}`);
      } else if (res.status === 403 && err.code === 'PASSWORD_CHANGE_REQUIRED') {
        go('/auth/password');
      } else if (res.status === 403 && err.code === 'MFA_ENROLLMENT_REQUIRED') {
        go('/auth/mfa');
      }
    }
    throw err;
  }

  if (res.status === 204) return undefined as T;
  const ctype = res.headers.get('content-type') || '';
  if (!ctype.includes('json')) {
    const text = await res.text();
    return (text as unknown) as T;
  }
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>('GET', path, undefined, opts),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('POST', path, body ?? {}, opts),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PUT', path, body ?? {}, opts),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) => request<T>('PATCH', path, body ?? {}, opts),
  del: <T>(path: string, opts?: RequestOptions) => request<T>('DELETE', path, undefined, opts),
};

/** Build a query string, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/** Lists may come as a bare array or wrapped in {items}. */
export function itemsOf<T>(v: unknown): T[] {
  if (Array.isArray(v)) return v as T[];
  if (v && typeof v === 'object' && Array.isArray((v as { items?: unknown }).items)) {
    return (v as { items: T[] }).items;
  }
  return [];
}

/** Human message for an error, in pt-BR. */
export function errorMessage(e: unknown): string {
  if (isApiError(e)) {
    const known: Record<string, string> = {
      INVALID_CREDENTIALS: 'Usuário ou senha inválidos.',
      MFA_REQUIRED: 'Informe o código do autenticador (TOTP) ou um código de recuperação.',
      INVALID_MFA: 'Código MFA inválido.',
      LOCKED: 'Conta temporariamente bloqueada por excesso de tentativas.',
      DISABLED: 'Conta desabilitada.',
      RATE_LIMITED: 'Muitas requisições. Aguarde e tente novamente.',
      NETWORK_ERROR: 'Não foi possível contactar a API.',
      ADOPTION_NOT_AUTHORIZED: 'ADOPTION_NOT_AUTHORIZED: aplicação em produção não autorizada.',
      LAB_UNAVAILABLE: 'LAB indisponível.',
      REAUTH_REQUIRED: 'Confirmação de senha necessária para esta ação.',
    };
    const base = known[e.code] ?? e.title;
    return e.detail && e.detail !== base ? `${base} — ${e.detail}` : base;
  }
  if (e instanceof Error) return e.message;
  return String(e);
}
