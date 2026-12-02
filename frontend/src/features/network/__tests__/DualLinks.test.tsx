import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { LinkHealth, LinksView } from '../../../api/types';
import { TipProvider } from '../../../ui/primitives';

const L1 = { id: 'wan1', name: 'enp3s0', iface: 'enp3s0', gw: '192.168.0.1', src: '192.168.0.36', table: 201, role: 'primary' as const };
const L2 = { id: 'wan2', name: 'enp1s0', iface: 'enp1s0', gw: '10.255.255.1', src: '10.255.255.2', table: 202, role: 'backup' as const };
const hist = (s: string) => [1, 2, 3].map((t) => ({ ts: t, state: s, rtt: s === 'UP' ? 10 : null }));
const H = (l: typeof L1 | typeof L2, s: 'UP' | 'DOWN', gw = true): LinkHealth => ({ ...l, state: s, gateway_ok: gw, gateway_rtt_ms: 0.4, rtt_ms: s === 'UP' ? 18 : null, loss_pct: s === 'UP' ? 0 : 100, last_ok: null, history: hist(s) });
let VIEW: LinksView;
vi.mock('../../../api/observed', () => ({
  useLinks: () => ({ data: VIEW, isLoading: false, error: null, refetch: () => {} }),
  useManaged: () => ({ data: { pending: null } }),
  useRoutesPlan: () => ({ mutate: vi.fn(), isPending: false }),
  useRoutesApply: () => ({ mutate: vi.fn(), isPending: false }),
  useFailover: () => ({ mutate: vi.fn(), isPending: false }),
}));
import { DualLinks, isBackupHealthy } from '../DualLinks';

const base = (): LinksView => ({ gate: 'x', confirm_s: 120, problems: [], active: { doc: { links: [], failover: { enabled: false }, static_routes: [] }, tx: null, by: null, at: null },
  failover: { on_backup: false, since: null, by: null }, kernel: null, health: null, health_at: null, candidates: [{ ...L1, why: 'rota padrão atual (DHCP)' }, { ...L2, why: 'enlace /30' }] });
const ui = () => render(<TipProvider><MemoryRouter><DualLinks /></MemoryRouter></TipProvider>);

describe('Dois links', () => {
  it('sem configuração: mostra os detectados e o passo 1 não muda a navegação', () => {
    VIEW = base();
    ui();
    expect(screen.getByRole('button', { name: /Configurar os dois links/ })).toBeEnabled();
    expect(screen.getByText(/A navegação não muda/)).toBeInTheDocument();
    expect(screen.getByText('rota padrão atual (DHCP)')).toBeInTheDocument();
  });

  it('reserva sem internet: failover bloqueado e explica o que falta no equipamento', () => {
    VIEW = base();
    VIEW.active.doc.links = [L1, L2];
    VIEW.health = { links: [H(L1, 'UP'), H(L2, 'DOWN')], failover: { enabled: false, decision: 'desligado' }, targets: [], interval_s: 10, events: [] };
    ui();
    expect(screen.getByRole('button', { name: 'Ligar failover' })).toBeDisabled();
    expect(screen.getByText(/o gateway responde, mas a internet não passa por ele/)).toBeInTheDocument();
    expect(within(screen.getByTestId('link-wan1')).getByText('navegação passa aqui')).toBeInTheDocument();
  });

  it('reserva saudável libera o failover; no reserva a navegação aparece no link 2', () => {
    VIEW = base();
    VIEW.active.doc = { links: [L1, L2], failover: { enabled: true }, static_routes: [] };
    VIEW.failover.on_backup = true;
    VIEW.health = { links: [H(L1, 'DOWN'), H(L2, 'UP')], failover: { enabled: true, decision: 'no reserva' }, targets: [], interval_s: 10, events: [] };
    ui();
    expect(within(screen.getByTestId('link-wan2')).getByText('navegação passa aqui')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Voltar ao principal agora' })).toBeEnabled();
    expect(isBackupHealthy(H(L2, 'UP'))).toBe(true);
    expect(isBackupHealthy({ ...H(L2, 'UP'), history: hist('UP').slice(0, 2) })).toBe(false);
  });
});
