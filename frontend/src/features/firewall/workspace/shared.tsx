/* Peças compartilhadas do workspace de Firewall: semântica de ação, busca (IP/CIDR/porta/texto), células. */
import {
  ArrowDown, Ban, Check, CornerDownRight, FileText, Gauge, OctagonX, Shuffle, Tag, Undo2, type LucideIcon,
} from 'lucide-react';
import type { FwRule } from '../../../api/types';
import { cn, type Sem } from '../../../ui/primitives';

export const ACTION_META: Record<string, { sem: Sem; icon: LucideIcon; label?: string; hint: string }> = {
  ALLOW: { sem: 'allow', icon: Check, hint: 'Aceita o pacote nesta base chain (outras base chains do mesmo hook ainda avaliam).' },
  DROP: { sem: 'drop', icon: Ban, hint: 'Descarta silenciosamente. Decisão final.' },
  REJECT: { sem: 'reject', icon: OctagonX, hint: 'Recusa com resposta (ICMP/TCP RST). Decisão final.' },
  LOG: { sem: 'info', icon: FileText, hint: 'Registra e continua para a próxima regra.' },
  MARK: { sem: 'inspect', icon: Tag, hint: 'Marca pacote/conexão (usado por policy routing / tailscaled).' },
  JUMP: { sem: 'info', icon: CornerDownRight, hint: 'Avalia outra chain e volta.' },
  GOTO: { sem: 'info', icon: CornerDownRight, hint: 'Avalia outra chain sem voltar.' },
  RETURN: { sem: 'unknown', icon: Undo2, hint: 'Volta para a chain chamadora.' },
  MASQUERADE: { sem: 'inspect', icon: Shuffle, hint: 'SNAT para o IP da interface de saída.' },
  SNAT: { sem: 'inspect', icon: Shuffle, hint: 'Traduz o endereço de origem.' },
  DNAT: { sem: 'inspect', icon: Shuffle, hint: 'Traduz o endereço de destino.' },
  REDIRECT: { sem: 'inspect', icon: Shuffle, hint: 'DNAT para o próprio firewall (ex.: interceptação de DNS).' },
  CONTINUE: { sem: 'unknown', icon: ArrowDown, hint: 'Sem veredito (ex.: só contador). Segue para a próxima regra.' },
};

export function ActionBadge({ rule, compact = false }: { rule: Pick<FwRule, 'action' | 'target' | 'rate_limited'>; compact?: boolean }) {
  const m = ACTION_META[rule.action] ?? ACTION_META.CONTINUE;
  const Icon = m.icon;
  return (
    <span className="inline-flex items-center gap-1">
      <span
        className={cn('inline-flex h-5 items-center gap-1 rounded-[5px] px-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wide', `text-${m.sem}`)}
        style={{ background: `var(--${m.sem}-bg)`, boxShadow: `inset 0 0 0 1px var(--${m.sem}-line)`, color: `var(--${m.sem})` }}
      >
        <Icon className="size-3" strokeWidth={2.4} />
        {rule.action}
        {!compact && rule.target ? <span className="font-normal normal-case opacity-80">→ {rule.target}</span> : null}
      </span>
      {rule.rate_limited && (
        <span className="inline-flex h-5 items-center gap-0.5 rounded-[5px] px-1 font-mono text-[10px] font-semibold text-alert" style={{ background: 'var(--alert-bg)' }} title="Regra com limit (rate limit)">
          <Gauge className="size-3" />RATE
        </span>
      )}
    </span>
  );
}

/* -------------------------------------------------- busca: IP/CIDR/porta/texto (filtra, nunca reordena) */
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
function ip4(s: string): number | null {
  const m = IPV4.exec(s);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}
/** true se `ip` está contido em `entry` (IP exato, CIDR ou intervalo a-b). */
export function ipMatches(ip: string, entry: string): boolean {
  const e = entry.replace(/^!/, '');
  const target = ip4(ip);
  if (target == null) return e.toLowerCase() === ip.toLowerCase();
  for (const part of e.split(',')) {
    if (part.includes('/')) {
      const [net, lenS] = part.split('/');
      const n = ip4(net);
      const len = Number(lenS);
      if (n == null || !(len >= 0 && len <= 32)) continue;
      const mask = len === 0 ? 0 : (~0 << (32 - len)) >>> 0;
      if (((n & mask) >>> 0) === ((target & mask) >>> 0)) return true;
    } else if (part.includes('-')) {
      const [a, b] = part.split('-').map(ip4);
      if (a != null && b != null && target >= a && target <= b) return true;
    } else if (ip4(part) === target) return true;
  }
  return false;
}
export function portMatches(port: number, entry: string): boolean {
  return entry.replace(/^!/, '').split(',').some((p) => {
    if (p.includes('-')) {
      const [a, b] = p.split('-').map(Number);
      return port >= a && port <= b;
    }
    return Number(p) === port;
  });
}

export function ruleMatches(r: FwRule, q: string): boolean {
  const query = q.trim();
  if (!query) return true;
  if (ip4(query) != null || /^[0-9a-f:]+$/i.test(query) && query.includes(':')) {
    return [...r.src, ...r.dst, r.nat?.to_addr ?? ''].some((e) => e && ipMatches(query, e));
  }
  if (/^\d{1,5}$/.test(query)) {
    const n = Number(query);
    return [...r.sport, ...r.dport, r.nat?.to_port ?? ''].some((e) => e && portMatches(n, e)) || String(r.order) === query;
  }
  const hay = [r.id, r.table, r.chain, r.family, r.action, r.target, r.proto, r.comment, r.manager, r.raw, ...r.src, ...r.dst, ...r.iif, ...r.oif, ...r.dport]
    .filter(Boolean).join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).every((t) => hay.includes(t));
}

export const fmtList = (xs: string[], any = 'any') => (xs.length ? xs.join(' ') : any);

/** Nome curto do gerenciador (origem por evidência do nome da tabela). */
export function managerShort(m: string): string {
  if (m.startsWith('tailscaled')) return 'tailscaled';
  if (m.startsWith('inframais-rede')) return 'inframais-rede';
  if (m.startsWith('iptables-nft')) return 'iptables-nft ?';
  return m;
}

export const OBSERVE_ONLY_TIP = 'A aplicação de regras ainda não foi autorizada neste appliance (OBSERVE_ONLY).';
