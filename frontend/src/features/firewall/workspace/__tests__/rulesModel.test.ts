import { describe, expect, it } from 'vitest';
import type { FirewallView, FwChain, FwRule } from '../../../../api/types';
import { buildFlow, CHIP_TEST, chainKey, displayIndex, sortRules } from '../rulesModel';

let n = 0;
const ch = (rank: number, family: string, table: string, chain: string, hook: string | null, prio: number | null, policy: string | null = null): FwChain =>
  ({ rank, family, table, chain, hook, type: hook ? 'filter' : null, prio, policy, manager: 'm', owner: 'o', rules: 0, kind: 'filter', referenced_by: [] });
const rule = (c: FwChain, order: number, action: string, extra: Partial<FwRule> = {}): FwRule => ({
  id: `r${++n}`, order, chain_rank: c.rank, kind: 'filter', family: c.family, table: c.table, chain: c.chain, hook: c.hook, base_chain: !!c.hook,
  handle: n, action, target: null, rate_limited: false, logs: false, proto: null, src: [], sport: [], dst: [], dport: [], iif: [], oif: [], ct_state: [], other: [],
  nat: null, packets: null, bytes: null, counter_present: false, comment: null, status: 'OK', confidence: 1, unsupported: [], manager: 'm', owner: 'o', raw: '', ...extra,
} as unknown as FwRule);

// ip filter INPUT (prio 0, drop) → jump ts-input; ip mooo/input (prio -10); regular chain com mesmo nome "INPUT" em outra tabela
const inF = ch(1, 'ip', 'filter', 'INPUT', 'input', 0, 'drop');
const inM = ch(0, 'ip', 'mooo', 'input', 'input', -10, 'accept');
const ts = ch(5, 'ip', 'filter', 'ts-input', null, null);
const sub = ch(6, 'ip', 'filter', 'ts-sub', null, null);
const other = ch(7, 'ip', 'other', 'INPUT', null, null);
const in6 = ch(2, 'ip6', 'filter', 'INPUT', 'input', 0, 'accept');
const rules = [
  rule(inF, 1, 'ALLOW', { dport: ['22'], counter_present: true, packets: 10 }),
  rule(inF, 2, 'JUMP', { target: 'ts-input' }),
  rule(inF, 3, 'CONTINUE'),
  rule(inF, 4, 'DROP', { counter_present: true, packets: 99 }),
  rule(ts, 1, 'ALLOW', { iif: ['tailscale0'] }),
  rule(ts, 2, 'GOTO', { target: 'ts-sub' }),
  rule(ts, 3, 'ALLOW'),                                  // depois de GOTO: nunca avaliada
  rule(sub, 1, 'RETURN'),
  rule(inM, 1, 'ALLOW'),
  rule(other, 1, 'DROP'),
  rule(in6, 1, 'ALLOW'),
];
const view = { chains: [inM, inF, in6, ts, sub, other], rules, policies: [], sets: [], interfaces: [] } as unknown as FirewallView;

describe('display index', () => {
  it('é 1..N na ordem (rank da chain, ORD) e independe de filtro', () => {
    const idx = displayIndex(rules);
    expect(idx.get(rules[8].id)).toBe(1);                // mooo/input rank 0 vem primeiro
    expect(idx.get(rules[0].id)).toBe(2);
    expect([...idx.values()].sort((a, b) => a - b)).toEqual(rules.map((_, i) => i + 1));
    const filtered = rules.filter(CHIP_TEST.DROP);
    expect(filtered.map((r) => idx.get(r.id))).toEqual([5, 11]); // índice original mantido após filtrar
  });
  it('ordenação é uma cópia e não altera ORD', () => {
    const idx = displayIndex(rules);
    const s = sortRules(rules, 'hits', -1, idx);
    expect(s[0].id).toBe(rules[3].id);
    expect(rules[3].order).toBe(4);
  });
});

describe('fluxo de avaliação', () => {
  const f = buildFlow(view, 'input', 'ip');
  it('base chains do hook por prioridade, só da família', () => {
    expect(f.chains.map((c) => chainKey(c.chain))).toEqual(['ip/mooo/input', 'ip/filter/INPUT']);
  });
  it('preserva ORD e esconde não-decisivas por padrão', () => {
    const steps = f.chains[1].steps;
    expect(steps[0]).toMatchObject({ type: 'rule', rule: { order: 1 } });
    expect(f.chains[1].hidden).toBe(1);
    expect(buildFlow(view, 'input', 'ip', true).chains[1].hidden).toBe(0);
  });
  it('JUMP expande a chain alvo da MESMA tabela; GOTO não volta; RETURN representado', () => {
    const j = f.chains[1].steps[1];
    expect(j.type).toBe('jump');
    if (j.type !== 'jump' || !j.target) throw new Error('sem alvo');
    expect(chainKey(j.target.chain)).toBe('ip/filter/ts-input');
    const g = j.target.steps.find((s) => s.type === 'jump');
    expect(g).toMatchObject({ goto: true });
    expect(j.target.steps.some((s) => s.type === 'rule' && s.rule.order === 3)).toBe(false);   // após GOTO não avalia
    expect(j.target.steps.at(-1)).toMatchObject({ type: 'end' });
    if (g?.type !== 'jump' || !g.target) throw new Error('goto sem alvo');
    expect(g.target.steps[0]).toMatchObject({ type: 'rule', rule: { action: 'RETURN' } });
  });
  it('base chain termina na policy; regular termina em RETURN implícito', () => {
    expect(f.chains[1].steps.at(-1)).toMatchObject({ type: 'end', verdict: 'DROP' });
    expect(f.chains[0].steps.at(-1)).toMatchObject({ type: 'end', verdict: 'ACCEPT' });
  });
  it('chain com mesmo nome em outra tabela não é confundida', () => {
    const all = JSON.stringify(f);
    expect(all.includes('"table":"other"')).toBe(false);
  });
  it('IPv6 usa as chains ip6', () => {
    expect(buildFlow(view, 'input', 'ip6').chains.map((c) => chainKey(c.chain))).toEqual(['ip6/filter/INPUT']);
  });
});
