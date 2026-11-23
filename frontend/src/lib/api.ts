// API v1 client. Session = HttpOnly cookie `fwc_session` (never readable/stored by JS).
// Mutations send X-CSRF-Token (double-submit cookie `fwc_csrf`). Errors are RFC 9457 problem+json.
// All UI data access goes through TanStack Query hooks (src/api/*) that call this client.

export const API_BASE = '/api/v1';

export interface Problem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
  [extra: string]: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly problem: Problem;

  constructor(status: number, problem: Problem) {
    const code = String(problem.code ?? `HTTP_${status}`);
    super(`${code}: ${problem.detail || problem.title || ''}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.title = String(problem.title ?? 'Erro');
    this.detail = String(problem.detail ?? '');
    this.problem = problem;
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;

/** Network failure (no HTTP answer): the CONTROL PLANE is unreachable — not the data plane. */
export class ControlPlaneOffline extends Error {
  constructor() {
    super('CONTROL_PLANE_OFFLINE');
    this.name = 'ControlPlaneOffline';
  }
}

type Hook<T> = T | null;
let onUnauthenticated: Hook<() => void> = null;
let onGate: Hook<(code: 'PASSWORD_CHANGE_REQUIRED' | 'MFA_ENROLLMENT_REQUIRED') => void> = null;
let reauth: Hook<() => Promise<boolean>> = null;
let onConnectivity: Hook<(online: boolean) => void> = null;

export function registerApiHooks(h: {
  unauthenticated?: () => void;
  gate?: (code: 'PASSWORD_CHANGE_REQUIRED' | 'MFA_ENROLLMENT_REQUIRED') => void;
  reauth?: () => Promise<boolean>;
  connectivity?: (online: boolean) => void;
}): void {
  onUnauthenticated = h.unauthenticated ?? onUnauthenticated;
  onGate = h.gate ?? onGate;
  reauth = h.reauth ?? reauth;
  onConnectivity = h.connectivity ?? onConnectivity;
}

let csrfMemory: string | null = null;
export const rememberCsrf = (t: string | null | undefined): void => {
  csrfMemory = t || null;
};

export function readCookie(name: string): string | null {
  for (const part of document.cookie ? document.cookie.split(';') : []) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return part.slice(i + 1).trim();
      }
    }
  }
  return null;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  ifMatch?: number | string;
  signal?: AbortSignal;
  /** return the body as a Blob (file downloads) */
  blob?: boolean;
  /** internal: already retried after re-auth */
  retried?: boolean;
}

function url(path: string, query?: RequestOptions['query']): string {
  const u = `${API_BASE}${path}`;
  if (!query) return u;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `${u}?${s}` : u;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { Accept: opts.blob ? '*/*' : 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') {
    const csrf = readCookie('fwc_csrf') ?? csrfMemory;
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  if (opts.ifMatch !== undefined) headers['If-Match'] = String(opts.ifMatch);
  let res: Response;
  try {
    res = await fetch(url(path, opts.query), {
      method,
      headers,
      credentials: 'same-origin',
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    onConnectivity?.(false);
    throw new ControlPlaneOffline();
  }
  onConnectivity?.(true);
  if (res.ok) {
    if (res.status === 204) return undefined as T;
    if (opts.blob) return (await res.blob()) as T;
    return (await res.json()) as T;
  }
  let problem: Problem = { status: res.status };
  try {
    problem = (await res.json()) as Problem;
  } catch {
    /* non-JSON error body */
  }
  const err = new ApiError(res.status, problem);
  if (res.status === 401 && err.code === 'UNAUTHENTICATED') onUnauthenticated?.();
  if (err.code === 'PASSWORD_CHANGE_REQUIRED' || err.code === 'MFA_ENROLLMENT_REQUIRED') onGate?.(err.code);
  if (err.code === 'REAUTH_REQUIRED' && !opts.retried && reauth) {
    if (await reauth()) return api<T>(path, { ...opts, retried: true });
  }
  throw err;
}

/** Lists may come as bare arrays or {items:[...]} — normalize. */
export function itemsOf<T>(x: { items?: T[] } | T[] | null | undefined): T[] {
  if (!x) return [];
  return Array.isArray(x) ? x : x.items ?? [];
}

/** Save a Blob as a file in the browser (download). */
export function saveBlob(blob: Blob, filename: string): void {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
