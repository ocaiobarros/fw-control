import { z } from 'zod';
import { name } from './common';

export const policySchema = z
  .object({
    name,
    enabled: z.boolean(),
    src_zones: z.array(z.string()),
    dst_zones: z.array(z.string()),
    src_addrs: z.array(z.string()),
    dst_addrs: z.array(z.string()),
    services: z.array(z.string()),
    action: z.enum(['ACCEPT', 'DROP', 'REJECT', 'LOG', 'RATE_LIMIT']),
    rate_limit: z.object({ rate: z.number().int().min(1), per: z.enum(['second', 'minute', 'hour']), burst: z.number().int().min(1) }).nullable(),
    log: z.boolean(),
    qos_class: z.enum(['PROTECTED', 'NORMAL', 'CONSTRAINED']).nullable(),
    description: z.string().max(1000),
    tags: z.array(z.string()),
  })
  .superRefine((v, ctx) => {
    if (v.action === 'RATE_LIMIT' && !v.rate_limit) ctx.addIssue({ code: 'custom', path: ['rate_limit'], message: 'RATE_LIMIT requer taxa' });
    if (v.src_zones.includes('SELF') && v.dst_zones.includes('SELF'))
      ctx.addIssue({ code: 'custom', path: ['dst_zones'], message: 'SELF→SELF não é suportado' });
  });
export type PolicyForm = z.infer<typeof policySchema>;

export const addressSchema = z.object({
  name,
  kind: z.enum(['HOST', 'NETWORK', 'RANGE', 'FQDN', 'ASN', 'GEO']),
  value: z.string().min(1),
  description: z.string().max(500),
});

export const serviceSchema = z.object({
  name,
  protocol: z.enum(['TCP', 'UDP', 'ICMP', 'ICMPV6', 'PROTO']),
  ports: z.string(), // "22, 8000-8100" → parsed by parsePorts
  icmp_types: z.array(z.string()),
  proto_number: z.number().int().min(0).max(255).nullable(),
  description: z.string().max(500),
});

export function parsePorts(s: string): { start: number; end: number }[] | string {
  const out: { start: number; end: number }[] = [];
  for (const part of s.split(',').map((x) => x.trim()).filter(Boolean)) {
    const m = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(part);
    if (!m) return `Porta inválida: ${part}`;
    const a = Number(m[1]);
    const b = Number(m[2] ?? m[1]);
    if (a > 65535 || b > 65535 || a > b) return `Faixa inválida: ${part}`;
    out.push({ start: a, end: b });
  }
  return out;
}
