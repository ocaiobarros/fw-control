import { z } from 'zod';
import { parseCidr, contains } from '../lib/net';
import { cidr, ifname, ip, mtu, name, optCidr, optIp, optNumber, vlanId } from './common';

export const wanLinkSchema = z
  .object({
    name,
    interface: ifname,
    provider: z.string().max(80),
    description: z.string().max(500),
    link_type: z.enum(['FIBER', 'ETHERNET_TRANSIT', 'PPPoE', 'CABLE', 'DSL', 'STARLINK', 'LTE', '5G', 'RADIO', 'SATELLITE', 'OTHER']),
    ipv4_mode: z.enum(['DHCP', 'STATIC', 'PPPOE', 'NONE']),
    ipv4_address: optCidr,
    ipv4_gateway: optIp,
    additional_blocks: z.array(cidr),
    ipv6_mode: z.enum(['NONE', 'SLAAC', 'DHCPV6', 'DHCPV6_PD', 'STATIC']),
    ipv6_addresses: z.array(z.string()),
    ipv6_gateway: optIp,
    delegated_prefix: optCidr,
    mtu,
    mss_policy: z.enum(['AUTO', 'DISABLED', 'CUSTOM']),
    mss_value: optNumber(z.number().int().min(536).max(9176)),
    down_mbps: z.number({ error: 'Informe a banda de download' }).int().min(1).max(400000),
    up_mbps: z.number({ error: 'Informe a banda de upload' }).int().min(1).max(400000),
    cost: z.number().int().min(0).max(1000),
    metered: z.boolean(),
    priority: z.number().int().min(0).max(65535),
    weight: optNumber(z.number().int().min(1).max(1000)),
    health_profile: z.string().nullable().optional(),
    failover_group: z.string().nullable().optional(),
    lb_group: z.string().nullable().optional(),
    nat_policy: z.enum(['MASQUERADE', 'SNAT_POOL', 'NONE']),
    enabled: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.ipv4_mode === 'STATIC') {
      if (!v.ipv4_address) ctx.addIssue({ code: 'custom', path: ['ipv4_address'], message: 'STATIC requer endereço/prefixo de trânsito' });
      if (!v.ipv4_gateway) ctx.addIssue({ code: 'custom', path: ['ipv4_gateway'], message: 'STATIC requer gateway' });
      const c = v.ipv4_address ? parseCidr(v.ipv4_address) : null;
      if (c && v.ipv4_gateway && !contains(c, v.ipv4_gateway))
        ctx.addIssue({ code: 'custom', path: ['ipv4_gateway'], message: 'Gateway fora da rede de trânsito' });
    }
    if (v.mss_policy === 'CUSTOM' && !v.mss_value) ctx.addIssue({ code: 'custom', path: ['mss_value'], message: 'MSS CUSTOM requer valor' });
    if (v.mss_policy === 'CUSTOM' && v.mss_value && v.mss_value > v.mtu - 40)
      ctx.addIssue({ code: 'custom', path: ['mss_value'], message: 'MSS maior que MTU − 40' });
  });
export type WanLinkForm = z.infer<typeof wanLinkSchema>;
export type WanLinkFormInput = z.input<typeof wanLinkSchema>;

export const vlanSchema = z.object({
  name,
  parent: ifname,
  vlan_id: vlanId,
  mtu,
  zone: z.string().nullable().optional(),
  ipv4: optCidr,
  ipv6: optCidr,
  dhcp: z.boolean(),
  description: z.string().max(500),
});
export type VlanForm = z.infer<typeof vlanSchema>;

export const lanSchema = z.object({
  name,
  interface: ifname,
  vlan_id: optNumber(z.number().int().min(1).max(4094)),
  zone: z.string().nullable().optional(),
  ipv4_cidr: optCidr,
  ipv6_prefix: optCidr,
  mtu,
  dhcp_mode: z.enum(['NONE', 'SERVER', 'RELAY']),
  ra_mode: z.enum(['NONE', 'SLAAC', 'STATEFUL', 'SLAAC_RDNSS']),
  dns_mode: z.enum(['FIREWALL', 'UPSTREAM', 'CUSTOM']),
  description: z.string().max(500),
});
export type LanForm = z.infer<typeof lanSchema>;
export type LanFormInput = z.input<typeof lanSchema>;

export const bondSchema = z.object({
  name,
  members: z.array(ifname).min(1, 'Selecione ao menos uma interface'),
  mode: z.enum(['active-backup', '802.3ad', 'balance-xor', 'balance-rr', 'broadcast', 'balance-tlb', 'balance-alb']),
  mtu,
});

export const probeSchema = z.object({
  kind: z.enum(['ICMP', 'TCP_CONNECT', 'DNS_QUERY', 'HTTPS_HEAD', 'UDP']),
  target: z.string().min(1).max(253),
  port: optNumber(z.number().int().min(1).max(65535)),
  query_name: z.string().nullable().optional(),
  expected_status: optNumber(z.number().int().min(100).max(599)),
  timeout_ms: z.number().int().min(50).max(10000),
  weight: z.number().int().min(1).max(100),
  role: z.enum(['GATEWAY', 'INTERNET', 'DNS', 'SERVICE']),
});
export const probeSetSchema = z
  .object({
    name,
    probes: z.array(probeSchema),
    quorum_up: z.number().int().min(1),
    quorum_degraded: z.number().int().min(1),
    interval_s: z.number().int().min(2).max(3600),
    jitter_pct: z.number().int().min(0).max(50),
  })
  .superRefine((v, ctx) => {
    if (v.probes.length && !(v.quorum_degraded <= v.quorum_up && v.quorum_up <= v.probes.length))
      ctx.addIssue({ code: 'custom', path: ['quorum_up'], message: 'Requer quorum_degraded ≤ quorum_up ≤ nº de probes' });
    if (v.probes.length && v.probes.filter((p) => p.role === 'INTERNET' || p.role === 'DNS').length < 2)
      ctx.addIssue({ code: 'custom', path: ['probes'], message: 'Nunca depender de um único alvo externo (mínimo 2 INTERNET/DNS)' });
  });

export const sdwanPolicySchema = z.object({
  name,
  enabled: z.boolean(),
  src_zones: z.array(z.string()),
  src_addrs: z.array(z.string()),
  dst_addrs: z.array(z.string()),
  services: z.array(z.string()),
  profile: z.string().nullable(),
  preference: z.enum(['BEST_QUALITY', 'LOW_LATENCY', 'LOW_LOSS', 'LOW_JITTER', 'CHEAPEST', 'HIGH_BANDWIDTH', 'MOST_STABLE', 'SPECIFIC_WAN', 'WAN_GROUP']),
  specific_link: z.string().nullable(),
  group: z.string().nullable(),
  fallback: z.array(z.string()),
  description: z.string().max(500),
});
export type SdwanPolicyForm = z.infer<typeof sdwanPolicySchema>;

export { cidr, ip };
