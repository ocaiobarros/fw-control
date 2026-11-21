// Left navigation: exact order required by the product spec. `perm` gates visibility and route access.
export interface NavItem {
  path: string;
  label: string;
  perm: string;
  children?: NavItem[];
}

/** "Rede" section submenu (order fixed by spec). Interfaces/Routing alias the top-level pages. */
export const NETWORK_SUBMENU: NavItem[] = [
  { path: '/rede', label: 'Visão Geral', perm: 'network.read' },
  { path: '/rede/interfaces', label: 'Interfaces', perm: 'network.read' },
  { path: '/rede/links', label: 'Links de Internet', perm: 'network.read' },
  { path: '/rede/redes-internas', label: 'Redes Internas', perm: 'network.read' },
  { path: '/rede/vlans', label: 'VLANs', perm: 'network.read' },
  { path: '/rede/bonding', label: 'Bonding', perm: 'network.read' },
  { path: '/rede/routing', label: 'Routing', perm: 'routing.read' },
  { path: '/rede/policy-routing', label: 'Policy Routing', perm: 'routing.read' },
  { path: '/rede/sdwan', label: 'SD-WAN', perm: 'network.read' },
  { path: '/rede/qualidade', label: 'Qualidade dos Links', perm: 'network.read' },
  { path: '/rede/avancado', label: 'Avançado', perm: 'network.read' },
];

export const NAV_ITEMS: NavItem[] = [
  { path: '/', label: 'Visão Geral', perm: 'dashboard.read' },
  { path: '/rede', label: 'Rede', perm: 'network.read', children: NETWORK_SUBMENU },
  { path: '/interfaces', label: 'Interfaces', perm: 'network.read' },
  { path: '/zonas', label: 'Zonas', perm: 'network.read' },
  { path: '/objetos', label: 'Objetos', perm: 'objects.read' },
  { path: '/firewall', label: 'Firewall', perm: 'policy.read' },
  { path: '/nat', label: 'NAT', perm: 'nat.read' },
  { path: '/roteamento', label: 'Roteamento', perm: 'routing.read' },
  { path: '/vpn', label: 'VPN', perm: 'vpn.read' },
  { path: '/protecao', label: 'Proteção', perm: 'security.read' },
  { path: '/qos', label: 'QoS', perm: 'network.read' },
  { path: '/inteligencia', label: 'Inteligência', perm: 'intel.read' },
  { path: '/sessoes', label: 'Sessões', perm: 'sessions.read' },
  { path: '/geo', label: 'Geo', perm: 'intel.read' },
  { path: '/asn', label: 'ASN', perm: 'intel.read' },
  { path: '/incidentes', label: 'Incidentes', perm: 'security.read' },
  { path: '/logs', label: 'Logs', perm: 'system.read' },
  { path: '/forense', label: 'Forense', perm: 'security.read' },
  { path: '/conformidade', label: 'Conformidade', perm: 'compliance.read' },
  { path: '/usuarios', label: 'Usuários', perm: 'users.read' },
  { path: '/auditoria', label: 'Auditoria', perm: 'audit.read' },
  { path: '/sistema', label: 'Sistema', perm: 'system.read' },
];

/** Write permission per candidate collection. */
export const COLLECTION_WRITE_PERM: Record<string, string> = {
  zones: 'network.write',
  address_objects: 'objects.write',
  address_groups: 'objects.write',
  services: 'objects.write',
  service_groups: 'objects.write',
  policies: 'policy.write',
  nat: 'nat.write',
  routes: 'routing.write',
  wan_links: 'network.write',
  link_groups: 'network.write',
  vlans: 'network.write',
  lan_networks: 'network.write',
  bonds: 'network.write',
  probe_sets: 'network.write',
  quality_profiles: 'network.write',
  sdwan_policies: 'routing.write',
};

/** Any of these allows creating a new candidate config version. */
export const CONFIG_CREATE_PERMS = ['policy.write', 'objects.write', 'network.write', 'nat.write', 'routing.write'];
