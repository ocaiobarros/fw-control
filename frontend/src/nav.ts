// Sidebar navigation. `perm` = read permission required (UX only; backend enforces RBAC).
export interface NavItem {
  path: string;
  label: string;
  perm: string;
  icon: string;
  children?: NavItem[];
  keywords?: string;
}

export const NAV: NavItem[] = [
  { path: '/', label: 'Visão Geral', perm: 'dashboard.read', icon: '◈' },
  {
    path: '/rede', label: 'Rede', perm: 'network.read', icon: '⇄',
    children: [
      { path: '/rede', label: 'Visão Geral', perm: 'network.read', icon: '·' },
      { path: '/rede/interfaces', label: 'Interfaces', perm: 'network.read', icon: '·' },
      { path: '/rede/zonas', label: 'Zonas', perm: 'network.read', icon: '·' },
      { path: '/rede/links', label: 'Links de Internet', perm: 'network.read', icon: '·', keywords: 'wan isp link adicionar' },
      { path: '/rede/internas', label: 'Redes Internas', perm: 'network.read', icon: '·', keywords: 'lan' },
      { path: '/rede/vlans', label: 'VLANs', perm: 'network.read', icon: '·', keywords: 'vlan trunk' },
      { path: '/rede/bonding', label: 'Bonding', perm: 'network.read', icon: '·', keywords: 'lacp bond' },
      { path: '/rede/routing', label: 'Routing', perm: 'routing.read', icon: '·', keywords: 'rotas' },
      { path: '/rede/policy-routing', label: 'Policy Routing', perm: 'routing.read', icon: '·', keywords: 'ip rule pbr' },
      { path: '/rede/qualidade', label: 'Qualidade dos Links', perm: 'network.read', icon: '·', keywords: 'latência jitter perda' },
      { path: '/rede/avancado', label: 'Avançado', perm: 'network.read', icon: '·', keywords: 'plano ownership catálogo' },
    ],
  },
  { path: '/objetos', label: 'Objetos', perm: 'objects.read', icon: '◇', keywords: 'host rede serviço grupo' },
  { path: '/firewall', label: 'Firewall', perm: 'policy.read', icon: '▣', keywords: 'regras políticas simular explicar' },
  { path: '/nat', label: 'NAT', perm: 'nat.read', icon: '↬', keywords: 'dnat snat masquerade port forward' },
  { path: '/sdwan', label: 'SD-WAN', perm: 'network.read', icon: '⑂', keywords: 'steering failover balanceamento' },
  { path: '/vpn', label: 'VPN', perm: 'vpn.read', icon: '⛨', keywords: 'openvpn clientes certificados' },
  { path: '/protecao', label: 'Proteção', perm: 'security.read', icon: '⛉' },
  { path: '/qos', label: 'QoS', perm: 'network.read', icon: '≋' },
  { path: '/inteligencia', label: 'Inteligência', perm: 'intel.read', icon: '◎' },
  { path: '/sessoes', label: 'Sessões', perm: 'sessions.read', icon: '⋯', keywords: 'conntrack fluxos' },
  { path: '/geo', label: 'Geo', perm: 'intel.read', icon: '◍' },
  { path: '/asn', label: 'ASN', perm: 'intel.read', icon: '#' },
  { path: '/incidentes', label: 'Incidentes', perm: 'audit.read', icon: '⚑' },
  { path: '/logs', label: 'Logs', perm: 'system.read', icon: '≡', keywords: 'journal gaps telemetria' },
  { path: '/forense', label: 'Forense', perm: 'audit.read', icon: '⌕', keywords: 'timeline' },
  { path: '/conformidade', label: 'Conformidade', perm: 'compliance.read', icon: '✓', keywords: 'rfc standards matriz' },
  { path: '/aprovacoes', label: 'Aprovações', perm: 'policy.read', icon: '⇵', keywords: 'four eyes' },
  { path: '/historico', label: 'Histórico', perm: 'policy.read', icon: '↺', keywords: 'versões comparar' },
  { path: '/usuarios', label: 'Usuários', perm: 'users.read', icon: '☺' },
  { path: '/auditoria', label: 'Auditoria', perm: 'audit.read', icon: '⎙' },
  { path: '/sistema', label: 'Sistema', perm: 'system.read', icon: '⚙', keywords: 'gates lab recursos preferências tema' },
];

/** Write permission per candidate collection — mirrors backend WRITE_PERM (api/routes_config.py). */
export const WRITE_PERM: Record<string, string> = {
  zones: 'network.write', address_objects: 'objects.write', address_groups: 'objects.write', services: 'objects.write',
  service_groups: 'objects.write', policies: 'policy.write', nat: 'nat.write', routes: 'routing.write', wan_links: 'network.write',
  link_groups: 'network.write', vlans: 'network.write', trunks: 'network.write', lan_networks: 'network.write', bonds: 'network.write',
  probe_sets: 'network.write', quality_profiles: 'network.write', sdwan_policies: 'network.write',
};

/** Which adoption gate governs each module (for OBSERVE ONLY badges). */
export const MODULE_GATE: Record<string, string> = {
  firewall: 'FIREWALL_POLICY', nat: 'NAT_POLICY', routing: 'STATIC_ROUTING', policyRouting: 'POLICY_ROUTING', vpn: 'VPN_CLIENT_LIFECYCLE',
  qos: 'QOS', protection: 'XDP_PROTECTION', interfaces: 'INTERFACE_MANAGEMENT', vlans: 'VLAN_MANAGEMENT', wan: 'WAN_LINK_MANAGEMENT',
  lan: 'LAN_MANAGEMENT', sdwanFailover: 'SDWAN_FAILOVER', sdwanLb: 'SDWAN_LOAD_BALANCE', bonding: 'BONDING', dhcp: 'DHCP_SERVER',
};
