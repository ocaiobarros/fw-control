// P0-12..P0-14: rotas agrupadas por tabela (main primeiro; Tailscale 52 e local recolhidas por padrão) e filtros que não reordenam.
import type { ObservedRoute } from '../../../api/types';
import { DEFAULT_COLLAPSED, groupRoutes } from '../RoutingPage';

const R = (o: Partial<ObservedRoute>): ObservedRoute => ({ family: 4, table: 'main', dst: 'default', gateway: null, dev: 'enp3s0', proto: 'kernel', metric: null, type: 'unicast', ...o });
const items = [
  R({ table: '52', dst: '100.64.0.5', dev: 'tailscale0', proto: null }), R({ table: 'local', dst: '172.16.0.1', type: 'local' }),
  R({ dst: 'default', gateway: '192.0.2.1', proto: 'dhcp' }), R({ dst: '172.16.0.0/23', dev: 'enp4s0' }), R({ family: 6, dst: 'default', gateway: 'fe80::1', proto: 'ra' }),
];
const F = { q: '', table: 'all', proto: 'all', dev: 'all', type: 'all' };

describe('routing groups', () => {
  it('main primeiro, depois 52, local por último; família separada', () => {
    const g = groupRoutes(items, 4, F);
    expect(g.map((x) => x.table)).toEqual(['main', '52', 'local']);
    expect(g[1].label).toBe('Tailscale — table 52');
    expect(g.flatMap((x) => x.routes).some((r) => r.gateway === 'fe80::1')).toBe(false);
    expect(DEFAULT_COLLAPSED).toEqual(['52', 'local']);
  });
  it('filtros por protocolo, interface, tabela e texto', () => {
    expect(groupRoutes(items, 4, { ...F, proto: 'dhcp' })[0].routes.map((r) => r.dst)).toEqual(['default']);
    expect(groupRoutes(items, 4, { ...F, dev: 'tailscale0' }).map((x) => x.table)).toEqual(['52']);
    expect(groupRoutes(items, 4, { ...F, table: 'main', q: '172.16' })[0].routes.map((r) => r.dst)).toEqual(['172.16.0.0/23']);
    expect(groupRoutes(items, 6, F)[0].routes[0].proto).toBe('ra');
  });
});
