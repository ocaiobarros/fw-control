import { z } from 'zod';
import { isCidr, isIp } from '../lib/net';

// Mirrors backend constraints (model.py / network.py). UX feedback only — backend is authoritative.
export const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.\- ]{0,62}$/;
export const IFNAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.@-]{0,14}\*?$/;

export const name = z.string().regex(NAME_RE, 'Nome: 1–63 caracteres (letras, números, _ . - espaço)');
export const ifname = z.string().regex(IFNAME_RE, 'Nome de interface inválido (máx. 15 caracteres)');
export const ip = z.string().refine(isIp, 'Endereço IP inválido');
export const ipv4 = ip.refine((v) => !v.includes(':'), 'Deve ser IPv4');
export const cidr = z.string().refine(isCidr, 'Use o formato endereço/prefixo (ex.: 10.0.0.1/24)');
export const optCidr = z.union([cidr, z.literal('')]).optional().nullable();
export const optIp = z.union([ip, z.literal('')]).optional().nullable();
export const mtu = z.number({ invalid_type_error: 'MTU numérico' }).int().min(576, 'MTU mínimo 576').max(9216, 'MTU máximo 9216');
export const vlanId = z.number({ invalid_type_error: 'VLAN numérica' }).int().min(1, 'VLAN 1–4094').max(4094, 'VLAN 1–4094');
export const port = z.number().int().min(0).max(65535);

/** react-hook-form gives NaN for empty numeric inputs (valueAsNumber) → treat as "not set". */
export const optNumber = (s: z.ZodNumber) => z.preprocess((v) => (typeof v === 'number' && Number.isNaN(v) ? null : v), s.nullable().optional());

/** '' → null for optional text fields before sending to the API. */
export function emptyToNull<T extends Record<string, unknown>>(o: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = v === '' ? null : v;
  return out as T;
}
