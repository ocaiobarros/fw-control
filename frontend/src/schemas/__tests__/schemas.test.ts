import { probeSetSchema, vlanSchema, wanLinkSchema } from '../network';
import { parsePorts } from '../firewall';
import { findOverlaps } from '../../lib/net';

const base = {
  name: 'ISP-A', interface: 'enp1s0', provider: '', description: '', link_type: 'FIBER' as const, ipv4_mode: 'STATIC' as const,
  ipv4_address: '200.10.10.2/30', ipv4_gateway: '200.10.10.1', additional_blocks: ['200.20.20.0/28'], ipv6_mode: 'NONE' as const,
  ipv6_addresses: [], ipv6_gateway: null, delegated_prefix: null, mtu: 1500, mss_policy: 'AUTO' as const, mss_value: null, down_mbps: 1000,
  up_mbps: 500, cost: 1, metered: false, priority: 100, weight: null, health_profile: null, failover_group: null, lb_group: null,
  nat_policy: 'MASQUERADE' as const, enabled: true,
};

describe('wanLinkSchema (mirrors backend network.WanLink)', () => {
  it('accepts transit /30 with a routed block that does not contain the gateway', () => {
    expect(wanLinkSchema.safeParse(base).success).toBe(true);
  });
  it('STATIC requires a gateway inside the transit network', () => {
    const r = wanLinkSchema.safeParse({ ...base, ipv4_gateway: '200.10.11.1' });
    expect(r.success).toBe(false);
  });
  it('MSS CUSTOM above MTU-40 is rejected', () => {
    expect(wanLinkSchema.safeParse({ ...base, mss_policy: 'CUSTOM', mss_value: 1490 }).success).toBe(false);
  });
});

describe('vlan / probes / ports', () => {
  it('VLAN id range 1–4094', () => {
    expect(vlanSchema.safeParse({ name: 'x', parent: 'eth0', vlan_id: 4095, mtu: 1500, dhcp: false, description: '' }).success).toBe(false);
  });
  it('probe set never depends on a single external target', () => {
    const r = probeSetSchema.safeParse({ name: 'p', probes: [{ kind: 'ICMP', target: '8.8.8.8', port: null, query_name: null, expected_status: null, timeout_ms: 1000, weight: 1, role: 'INTERNET' }], quorum_up: 1, quorum_degraded: 1, interval_s: 10, jitter_pct: 20 });
    expect(r.success).toBe(false);
  });
  it('parses port lists and rejects bad ranges', () => {
    expect(parsePorts('22, 8000-8100')).toEqual([{ start: 22, end: 22 }, { start: 8000, end: 8100 }]);
    expect(typeof parsePorts('90-80')).toBe('string');
  });
  it('reports the SOURCE of an overlap', () => {
    expect(findOverlaps('10.10.0.0/24', [{ label: 'LAN Financeiro', cidr: '10.10.0.0/25' }, { label: 'DMZ', cidr: '10.20.0.0/24' }])).toEqual([{ label: 'LAN Financeiro', cidr: '10.10.0.0/25' }]);
  });
});
