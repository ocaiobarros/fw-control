import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FirewallView, FwChain, FwRule } from '../../../../api/types';
import { TipProvider } from '../../../../ui/primitives';
import { RulesExplorer } from '../RulesExplorer';

const ch = (rank: number, table: string, chain: string, hook: string | null, prio: number | null, policy: string | null): FwChain =>
  ({ rank, family: 'ip', table, chain, hook, type: hook ? 'filter' : null, prio, policy, manager: 'inframais-rede.service', owner: 'CUSTOM_SCRIPT', rules: 0, kind: 'filter', referenced_by: [] });
let n = 0;
const rule = (c: FwChain, order: number, action: string, extra: Partial<FwRule> = {}): FwRule => ({
  id: `id${++n}`, order, chain_rank: c.rank, kind: 'filter', family: 'ip', table: c.table, chain: c.chain, hook: c.hook, base_chain: !!c.hook, handle: n,
  action, target: null, rate_limited: false, logs: false, proto: 'tcp', src: [], sport: [], dst: [], dport: [], iif: [], oif: [], ct_state: [], other: [], nat: null,
  packets: null, bytes: null, counter_present: false, comment: null, status: 'MANAGED_CANDIDATE', confidence: 1, unsupported: [], manager: 'm', owner: 'o', raw: `raw ${n}`, ...extra,
} as FwRule);
const INPUT = ch(0, 'mooo_input', 'input', 'input', 0, 'drop');
const TS = ch(1, 'filter', 'ts-input', null, null, null);
const rules = [
  rule(INPUT, 1, 'ALLOW', { dport: ['22'], comment: 'SSH', counter_present: true, packets: 5, bytes: 500 }),
  rule(INPUT, 2, 'DROP', { comment: 'Invalid', counter_present: true, packets: 900, bytes: 9000 }),
  rule(INPUT, 3, 'ALLOW', { dport: ['53'], comment: 'DNS', proto: 'udp' }),
  rule(TS, 1, 'ALLOW', { iif: ['tailscale0'], comment: 'tailscale' }),
];
const view = { source: 'OBSERVED', collected_at: null, mode: 'OBSERVE_ONLY', chains: [INPUT, TS], rules, policies: [], sets: [], interfaces: [] } as unknown as FirewallView;

let loc = '';
function Spy() { loc = useLocation().search; return null; }
const ui = (url = '/firewall/rules') => render(
  <TipProvider><MemoryRouter initialEntries={[url]}><Routes><Route path="/firewall/:tab" element={<><RulesExplorer view={view} kind="filter" title="Regras" /><Spy /></>} /></Routes></MemoryRouter></TipProvider>);
const tab = (name: RegExp) => screen.getByRole('tab', { name });

beforeAll(() => {   // jsdom não faz layout: a tabela virtualizada precisa de uma altura de viewport
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 1400 });
  HTMLElement.prototype.getBoundingClientRect = function () { return { width: 1400, height: 800, top: 0, left: 0, bottom: 800, right: 1400, x: 0, y: 0, toJSON() { return {}; } } as DOMRect; };
});

describe('Firewall Rules multi-view', () => {
  beforeEach(() => { try { localStorage.clear(); } catch { /* ok */ } });

  it('Lista é a visão padrão, com índice visual e aviso de ordem', () => {
    ui();
    expect(tab(/Lista/)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('rules-list')).toBeInTheDocument();
    expect(screen.getByText(/Lista operacional consolidada/)).toBeInTheDocument();
    const rows = within(screen.getByTestId('rules-list')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);
  });

  it('busca e filtros persistem ao trocar de visão (estado na URL)', async () => {
    ui();
    fireEvent.change(screen.getByLabelText('Buscar regras'), { target: { value: 'tailscale' } });
    fireEvent.click(screen.getByRole('button', { name: 'ALLOW' }));
    fireEvent.click(tab(/Por Chain/));
    expect(loc).toContain('view=chain');
    expect(loc).toContain('q=tailscale');
    expect(loc).toContain('f=ALLOW');
    expect(await screen.findByTestId('rules-chain')).toBeInTheDocument();
    expect((screen.getByLabelText('Buscar regras') as HTMLInputElement).value).toBe('tailscale');
    fireEvent.click(tab(/Fluxo/));
    expect(await screen.findByTestId('rules-flow')).toBeInTheDocument();
    fireEvent.click(tab(/Lista/));
    expect(await screen.findByTestId('rules-list')).toBeInTheDocument();
    expect((screen.getByLabelText('Buscar regras') as HTMLInputElement).value).toBe('tailscale');
  });

  it('filtrar mantém o índice visual original (não renumera)', () => {
    ui('/firewall/rules?f=DROP');
    const rows = within(screen.getByTestId('rules-list')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('2')).toBeInTheDocument();
  });

  it('ordenar por coluna mostra o aviso de que não é a ordem de avaliação', () => {
    ui();
    fireEvent.click(screen.getByRole('columnheader', { name: /Hits/ }));
    expect(screen.getByRole('status')).toHaveTextContent('NÃO representa a sequência de avaliação');
    expect(loc).toContain('sort=hits');
  });

  it('Por Chain mostra ORD real e header com policy; o mesmo drawer abre nas visões', async () => {
    ui('/firewall/rules?view=chain');
    expect(await screen.findByText(/policy drop/)).toBeInTheDocument();
    const row = document.querySelector(`[data-rule-id="${rules[1].id}"]`) as HTMLElement;
    fireEvent.click(row);
    expect(screen.getByRole('dialog')).toHaveTextContent('ORD 2');
    fireEvent.click(screen.getByRole('tab', { name: 'Avançado' }));
    expect(screen.getByRole('dialog')).toHaveTextContent(rules[1].id);
  });

  it('a visão escolhida fica salva para a próxima vez', () => {
    const { unmount } = ui();
    fireEvent.click(tab(/Fluxo/));
    unmount();
    ui();
    expect(tab(/Fluxo/)).toHaveAttribute('aria-selected', 'true');
  });
  it('?rule=<id> abre o detalhe da regra direto (link vindo do NAT)', async () => {
    ui('/firewall/rules?rule=id2');
    expect(await screen.findByRole('tab', { name: 'Origem/Destino' })).toBeInTheDocument();   // abas do drawer da regra
  });
});
