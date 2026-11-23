/*
 * Modelo puro das 3 visões de regras (Lista · Por Chain · Fluxo). Sem React: testável.
 *
 * Semântica (nftables):
 *  - Identidade da regra = rule.id (estável, do handle do kernel). Nunca o índice visual nem a posição.
 *  - ORD (chain_order) = posição REAL local dentro da chain (family/table/chain).
 *  - DISPLAY_INDEX = 1..N só para a LISTA, calculado sobre o dataset completo do tipo, em ordem (rank da chain, ORD).
 *    Filtros NÃO renumeram (mantém o índice original). Não é persistido nem auditado.
 *  - Chain é identificada por family/table/chain (nunca só pelo nome).
 *  - Fluxo: por hook, base chains em ordem de prioridade; JUMP volta ao chamador (RETURN/fim da chain),
 *    GOTO não volta; DROP/REJECT encerram; ACCEPT encerra a chain e o pacote segue para a próxima base chain do hook.
 */
import type { FirewallView, FwChain, FwRule } from '../../../api/types';

export type ViewMode = 'list' | 'chain' | 'flow';
export const VIEW_MODES: ViewMode[] = ['list', 'chain', 'flow'];
export const chainKey = (c: Pick<FwChain, 'family' | 'table' | 'chain'>) => `${c.family}/${c.table}/${c.chain}`;
export const ruleChainKey = (r: Pick<FwRule, 'family' | 'table' | 'chain'>) => `${r.family}/${r.table}/${r.chain}`;

/** rule.id → índice visual 1..N (ordem: rank da chain, depois ORD). Calculado sobre TODAS as regras do tipo. */
export function displayIndex(rules: FwRule[]): Map<string, number> {
  const sorted = [...rules].sort((a, b) => a.chain_rank - b.chain_rank || a.order - b.order);
  return new Map(sorted.map((r, i) => [r.id, i + 1]));
}

/* ---------------------------------------------------------------- filtros rápidos (filtram, nunca reordenam) */
export type Chip = 'ALLOW' | 'DROP' | 'REJECT' | 'JUMP' | 'TCP' | 'UDP' | 'ICMP' | 'IPv4' | 'IPv6' | 'MGMT' | 'VPN' | 'DNS' | 'HAS_HITS' | 'ACTIVE' | 'UNUSED' | 'NO_COUNTER' | 'OPAQUE';
export const CHIP_LABEL: Record<Chip, string> = {
  ALLOW: 'ALLOW', DROP: 'DROP', REJECT: 'REJECT', JUMP: 'JUMP/GOTO', TCP: 'TCP', UDP: 'UDP', ICMP: 'ICMP', IPv4: 'IPv4', IPv6: 'IPv6',
  MGMT: 'Gerência', VPN: 'VPN', DNS: 'DNS', HAS_HITS: 'Com hits', ACTIVE: 'Ativa', UNUSED: 'Sem uso', NO_COUNTER: 'Sem contador', OPAQUE: 'OPAQUE',
};
export const CHIP_HINT: Partial<Record<Chip, string>> = {
  MGMT: 'Regras ligadas a SSH (22), painel web (443/8443/8744/9443/8097) e gerência de VPN — quando classificável pelas portas.',
  VPN: 'OpenVPN (1194/1195), Tailscale (41641) ou interfaces tun0/tun1/tailscale0.',
  DNS: 'Porta 53.',
  HAS_HITS: 'Contador com pacotes > 0 (desde o último carregamento do ruleset).',
  ACTIVE: 'Contador aumentou em algum ciclo observado pelo coletor.',
  UNUSED: 'Contador sem nenhum aumento por ≥ 24 h de observação contínua (nunca por 0 instantâneo).',
  NO_COUNTER: 'Regra sem "counter" no nftables: não há como saber se é usada (N/A, não zero).',
  OPAQUE: 'O parser não compreende toda a regra: semântica não é traduzida (ver Raw).',
};
const ports = (r: FwRule) => [...r.dport, ...r.sport].flatMap((p) => p.replace(/^!/, '').split(','));
const hasPort = (r: FwRule, set: string[]) => ports(r).some((p) => set.includes(p));
const ifs = (r: FwRule) => [...r.iif, ...r.oif].flatMap((x) => x.replace(/^!/, '').split(','));
const MGMT_PORTS = ['22', '443', '8443', '8744', '9443', '8097', '7505', '7506'];
const VPN_PORTS = ['1194', '1195', '41641'];
export const CHIP_TEST: Record<Chip, (r: FwRule) => boolean> = {
  ALLOW: (r) => r.action === 'ALLOW',
  DROP: (r) => r.action === 'DROP',
  REJECT: (r) => r.action === 'REJECT',
  JUMP: (r) => r.action === 'JUMP' || r.action === 'GOTO',
  TCP: (r) => (r.proto ?? '').includes('tcp'),
  UDP: (r) => (r.proto ?? '').includes('udp'),
  ICMP: (r) => (r.proto ?? '').includes('icmp'),
  IPv4: (r) => r.family === 'ip' || r.family === 'inet',
  IPv6: (r) => r.family === 'ip6' || r.family === 'inet',
  MGMT: (r) => hasPort(r, MGMT_PORTS),
  VPN: (r) => hasPort(r, VPN_PORTS) || ifs(r).some((i) => /^(tun\d+|tailscale\d+)$/.test(i)),
  DNS: (r) => hasPort(r, ['53']),
  HAS_HITS: (r) => r.counter_present && (r.packets ?? 0) > 0,
  ACTIVE: (r) => r.usage === 'ACTIVE',
  UNUSED: (r) => r.usage === 'UNUSED',
  NO_COUNTER: (r) => !r.counter_present,
  OPAQUE: (r) => r.status === 'OPAQUE_UNMANAGED',
};
export const CHIP_GROUPS: Chip[][] = [['ALLOW', 'DROP', 'REJECT', 'JUMP'], ['TCP', 'UDP', 'ICMP', 'IPv4', 'IPv6'], ['MGMT', 'VPN', 'DNS'], ['HAS_HITS', 'ACTIVE', 'UNUSED', 'NO_COUNTER', 'OPAQUE']];

/* ---------------------------------------------------------------- ordenação da LISTA (cópia sinalizada) */
export type SortKey = 'index' | 'hits' | 'action' | 'proto' | 'src' | 'chain' | 'last_hit';
export function sortRules(rules: FwRule[], key: SortKey, dir: 1 | -1, idx: Map<string, number>): FwRule[] {
  const by = (r: FwRule): number | string => {
    switch (key) {
      case 'hits': return r.counter_present ? r.packets ?? -1 : -2;
      case 'last_hit': return r.last_hit ?? -1;
      case 'action': return r.action;
      case 'proto': return r.proto ?? '';
      case 'src': return r.src.join(' ');
      case 'chain': return `${r.chain} ${r.table}`;
      default: return idx.get(r.id) ?? 0;
    }
  };
  return [...rules].sort((a, b) => {
    const x = by(a), y = by(b);
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return c * dir || (idx.get(a.id) ?? 0) - (idx.get(b.id) ?? 0);
  });
}

/* ---------------------------------------------------------------- FLUXO DE AVALIAÇÃO */
export type FlowStep =
  | { type: 'rule'; rule: FwRule; decisive: boolean }
  | { type: 'jump'; rule: FwRule; goto: boolean; target: FlowChain | null; missing?: string; cycle?: boolean }
  | { type: 'end'; text: string; verdict: 'ACCEPT' | 'DROP' | 'RETURN' | 'CONTINUE' };
export interface FlowChain { chain: FwChain; base: boolean; steps: FlowStep[]; hidden: number }
export interface FlowHook { hook: string; family: string; chains: FlowChain[]; note: string }

const DECISIVE = new Set(['DROP', 'REJECT', 'ALLOW', 'RETURN', 'DNAT', 'SNAT', 'MASQUERADE', 'REDIRECT']);
export const FLOW_HOOKS = ['prerouting', 'input', 'forward', 'output', 'postrouting'] as const;

/** Uma família de pacote (ip|ip6) passa pelas base chains das tabelas 'ip'/'ip6' correspondentes E 'inet'. */
const famMatches = (chainFam: string, pkt: string) => chainFam === pkt || chainFam === 'inet';

function expandChain(view: FirewallView, ch: FwChain, depth: number, stack: string[], showAll: boolean): FlowChain {
  const rules = view.rules.filter((r) => r.chain_rank === ch.rank).sort((a, b) => a.order - b.order);
  const steps: FlowStep[] = [];
  let hidden = 0;
  for (const r of rules) {
    if ((r.action === 'JUMP' || r.action === 'GOTO') && r.target) {
      const tgt = view.chains.find((c) => c.family === r.family && c.table === r.table && c.chain === r.target) ?? null;
      const key = tgt ? chainKey(tgt) : '';
      if (!tgt) steps.push({ type: 'jump', rule: r, goto: r.action === 'GOTO', target: null, missing: `${r.family} ${r.table}/${r.target}` });
      else if (stack.includes(key) || depth >= 8) steps.push({ type: 'jump', rule: r, goto: r.action === 'GOTO', target: null, cycle: true });
      else steps.push({ type: 'jump', rule: r, goto: r.action === 'GOTO', target: expandChain(view, tgt, depth + 1, [...stack, key], showAll) });
      if (r.action === 'GOTO') {
        steps.push({ type: 'end', verdict: 'CONTINUE', text: 'GOTO: não volta para esta chain — o resultado da chain alvo vale como fim desta.' });
        return { chain: ch, base: !!ch.hook, steps, hidden };
      }
      continue;
    }
    const decisive = DECISIVE.has(r.action);
    if (!decisive && !showAll) { hidden++; continue; }
    steps.push({ type: 'rule', rule: r, decisive });
  }
  if (ch.hook) {
    const pol = (ch.policy ?? 'accept').toUpperCase();
    steps.push({ type: 'end', verdict: pol === 'DROP' ? 'DROP' : 'ACCEPT', text: `Nenhuma regra decidiu → policy ${pol} da base chain${pol === 'ACCEPT' ? ' (segue para a próxima base chain do hook)' : ' (descartado)'}` });
  } else {
    steps.push({ type: 'end', verdict: 'RETURN', text: 'Fim da chain regular → volta (RETURN implícito) para a regra seguinte de quem chamou' });
  }
  return { chain: ch, base: !!ch.hook, steps, hidden };
}

/** Fluxo real para um hook e família de pacote: base chains por prioridade. Empate de prioridade: o kernel usa a ordem de
 *  registro (não exposta pelo nft) — a UI sinaliza; aqui o desempate é só de exibição (rank). */
export function buildFlow(view: FirewallView, hook: string, family: 'ip' | 'ip6', showAll = false): FlowHook {
  const bases = view.chains.filter((c) => c.hook === hook && famMatches(c.family, family))
    .sort((a, b) => (a.prio ?? 0) - (b.prio ?? 0) || a.rank - b.rank);
  return {
    hook, family,
    chains: bases.map((c) => expandChain(view, c, 0, [chainKey(c)], showAll)),
    note: bases.length === 0 ? 'Nenhuma base chain neste hook para esta família: o kernel não filtra aqui (aceite implícito).'
      : 'Base chains em ordem de prioridade (menor primeiro). DROP/REJECT em qualquer uma é final; ACCEPT encerra só a chain atual e o pacote segue para a próxima.',
  };
}
