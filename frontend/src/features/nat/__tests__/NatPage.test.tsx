import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { NatInbound, NatOutbound, NatViewData } from '../../../api/types';
import { TipProvider } from '../../../ui/primitives';

const base = { family: 'ip', hook: 'prerouting', handle: 1, owner: 'o', manager: 'inframais-rede.service', proto: 'tcp', bytes: null, comment: null,
  other: [], unsupported: [], usage: 'NOT_ENOUGH_DATA', last_hit: null, observed_s: 60 };
const dnat: NatInbound = { ...base, id: 'd1', table: 'mooo_emerg', chain: 'emerg_pre', order: 1, kind: 'DNAT', opaque: false, packets: null, counter_present: false,
  entry: { iif: ['enp4s0'], dst: ['172.16.0.1'], dport: ['8080'], src: [] }, to: { addr: '172.16.0.18', port: '8080', source: 'RULE' },
  observed_flows: 0, translated_flows: 0, observed_targets: [], hairpin_by: ['m1'] };
const op = (id: string, port: string, packets: number): NatInbound => ({ ...base, id, table: 'nat', chain: 'PREROUTING', order: 1, kind: 'DNAT', opaque: true,
  unsupported: ['xt target DNAT (iptables-nft compat, opaque)'], packets, counter_present: true,
  entry: { iif: [], dst: ['129.121.42.254'], dport: [port], src: [] }, to: { addr: null, port: null, source: 'UNKNOWN' },
  observed_flows: 0, translated_flows: 0, observed_targets: [], hairpin_by: [] });
const masq: NatOutbound = { ...base, id: 'm1', hook: 'postrouting', table: 'mooo_emerg', chain: 'emerg_nat', order: 2, kind: 'MASQUERADE', opaque: false, packets: null,
  counter_present: false, other: ['ct_status in dnat'], src: [], dst: ['172.16.0.18'], dport: ['8080'], oif: ['enp4s0'],
  to: { addr: '172.16.0.1', port: null, source: 'INTERFACE' }, observed_flows: null, observed_translated: [], hairpin: true, hairpin_for: ['d1'] };
const DATA: NatViewData = {
  source: 'OBSERVED', collected_at: null, conntrack_at: null, note: 'nota.',
  summary: { total: 4, inbound: 3, outbound: 1, structural: 0, dnat: 3, redirect: 0, snat: 0, masquerade: 1, opaque: 2, unknown_target: 2, hairpin: 1 },
  inbound: [dnat, op('o1', '110', 0), op('o2', '443', 4203)], outbound: [masq], structural: [],
  sessions: { sampled: 700, snat: 600, dnat: 7, both: 0, none: 93 },
};
vi.mock('../../../api/observed', () => ({ useNatView: () => ({ data: DATA, isLoading: false, error: null, refetch: () => {} }) }));

import { groupInbound, ObservedNat, ruleLink } from '../NatPage';

describe('NAT observado', () => {
  it('agrupa portas da mesma publicação opaca e nunca inventa o destino', () => {
    const g = groupInbound(DATA.inbound);
    expect(g).toHaveLength(2);
    expect(g[1].rules.map((r) => r.entry.dport[0])).toEqual(['110', '443']);
    render(<TipProvider><MemoryRouter><ObservedNat /></MemoryRouter></TipProvider>);
    const rows = screen.getAllByTestId('nat-in');
    expect(within(rows[0]).getByText('172.16.0.18:8080')).toBeInTheDocument();
    expect(within(rows[0]).getByText('na regra')).toBeInTheDocument();
    expect(within(rows[1]).getByText('não exposto')).toBeInTheDocument();
    expect(within(rows[1]).getByText('desconhecido')).toBeInTheDocument();
    expect(within(rows[1]).getByText('4.203 pkt')).toBeInTheDocument();
    expect(screen.getByText(/2 redirecionamento\(s\) com destino não exposto/)).toBeInTheDocument();
  });

  it('liga hairpin ↔ publicação e linka para a regra', () => {
    render(<TipProvider><MemoryRouter><ObservedNat /></MemoryRouter></TipProvider>);
    const out = screen.getByTestId('nat-out');
    expect(within(out).getByText('hairpin')).toBeInTheDocument();
    expect(within(out).getByText(/atende 172.16.0.1:8080 → 172.16.0.18:8080/)).toBeInTheDocument();
    expect(within(screen.getAllByTestId('nat-in')[0]).getByRole('link', { name: 'mooo_emerg/emerg_nat' })).toHaveAttribute('href', ruleLink('m1'));
    expect(screen.getByText('607')).toBeInTheDocument();      // conexões com NAT agora (snat+dnat)
    expect(screen.getByRole('link', { name: /ver conexões com NAT/ })).toHaveAttribute('href', '/sessoes?nat=1');   // rota real (pt-BR)
  });
});
