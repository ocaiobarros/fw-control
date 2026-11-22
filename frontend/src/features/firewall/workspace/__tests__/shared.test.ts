// UX-FW §20, §103-105: busca entende IP/CIDR/porta e FILTRA sem reordenar.
import type { FwRule } from '../../../../api/types';
import { ipMatches, portMatches, ruleMatches } from '../shared';

const rule = (o: Partial<FwRule>): FwRule => ({
  id: 'x', order: 1, chain_rank: 0, kind: 'filter', family: 'ip', table: 'mooo_input', chain: 'input', hook: 'input', base_chain: true, handle: 1,
  action: 'ALLOW', target: null, rate_limited: false, logs: false, proto: 'tcp', src: [], sport: [], dst: [], dport: [], iif: [], oif: [], ct_state: [], other: [],
  nat: null, packets: null, bytes: null, counter_present: false, comment: null, status: 'MANAGED_CANDIDATE', confidence: 1, unsupported: [], manager: 'm', owner: 'o', raw: '', ...o,
});

describe('firewall search', () => {
  it('IP dentro de CIDR, intervalo e negação', () => {
    expect(ipMatches('172.16.0.51', '172.16.0.0/23')).toBe(true);
    expect(ipMatches('172.16.2.1', '172.16.0.0/23')).toBe(false);
    expect(ipMatches('10.0.0.5', '10.0.0.1-10.0.0.9')).toBe(true);
    expect(ipMatches('10.0.0.5', '!10.0.0.0/8')).toBe(true);
  });
  it('porta em lista e intervalo', () => {
    expect(portMatches(443, '80,443,9443')).toBe(true);
    expect(portMatches(1500, '1024-65535')).toBe(true);
    expect(portMatches(22, '80')).toBe(false);
  });
  it('filtra preservando a ordem de avaliação', () => {
    const rs = [rule({ id: 'a', order: 1, dport: ['53'] }), rule({ id: 'b', order: 2, dport: ['443'] }), rule({ id: 'c', order: 3, dport: ['53'], src: ['172.16.0.0/23'] })];
    expect(rs.filter((r) => ruleMatches(r, '53')).map((r) => r.order)).toEqual([1, 3]);
    expect(rs.filter((r) => ruleMatches(r, '172.16.0.9')).map((r) => r.id)).toEqual(['c']);
    expect(rs.filter((r) => ruleMatches(r, 'mooo_input')).length).toBe(3);
  });
});
