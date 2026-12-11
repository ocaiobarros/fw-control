// Sidebar navigation. `perm` = read permission required (UX only; backend enforces RBAC).
import {
  Activity, BookCheck, Boxes, Cable, FileClock, Flag, Gauge, GitBranch, GitPullRequestArrow, Globe2, History,
  LayoutDashboard, Layers, Network, Radar, Route, ScrollText, Server, Settings2, Shield, ShieldCheck, Split, Users, Waypoints,
  Workflow, type LucideIcon, Fingerprint, Network as NetIcon, Shuffle, KeyRound, SearchCode, LockOpen,
} from 'lucide-react';

export interface NavItem {
  path: string;
  label: string;
  perm: string;
  icon: LucideIcon;
  keywords?: string;
  /** Feature congelada: aparece desabilitada com badge FUTURE, sem link (sem página fake). */
  future?: boolean;
}
export interface NavGroup { id: string; label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  { id: 'overview', label: 'Overview', items: [
    { path: '/', label: 'Dashboard', perm: 'dashboard.read', icon: LayoutDashboard },
    { path: '/rede', label: 'Topologia', perm: 'network.read', icon: Workflow, keywords: 'mapa grafo rede' },
  ] },
  { id: 'network', label: 'Network', items: [
    { path: '/rede/interfaces', label: 'Interfaces', perm: 'network.read', icon: Cable, keywords: 'nic link carrier mtu' },
    { path: '/rede/links', label: 'Links de Internet', perm: 'network.read', icon: Globe2, keywords: 'wan isp gateway' },
    { path: '/rede/internas', label: 'Redes Internas', perm: 'network.read', icon: Network, keywords: 'lan dhcp dns' },
    { path: '/rede/vlans', label: 'VLANs', perm: 'network.read', icon: Layers, keywords: 'vlan trunk 802.1q' },
    { path: '/rede/zonas', label: 'Zonas', perm: 'network.read', icon: Boxes, keywords: 'zone wan lan vpn' },
    { path: '/rede/routing', label: 'Routing', perm: 'routing.read', icon: Route, keywords: 'rotas tabela main 52 tailscale' },
    { path: '/rede/policy-routing', label: 'Policy Routing', perm: 'routing.read', icon: GitBranch, keywords: 'ip rule pbr fwmark' },
    { path: '/rede/avancado', label: 'Ownership', perm: 'network.read', icon: Fingerprint, keywords: 'gerenciadores catálogo avançado' },
  ] },
  { id: 'security', label: 'Security', items: [
    { path: '/firewall', label: 'Firewall', perm: 'policy.read', icon: Shield, keywords: 'regras chain hook nft explicar' },
    { path: '/objetos', label: 'Objetos', perm: 'objects.read', icon: Boxes, keywords: 'sets ipset grupos' },
    { path: '/nat', label: 'NAT', perm: 'nat.read', icon: Shuffle, keywords: 'dnat snat masquerade port forward' },
    { path: '/dns/excecoes', label: 'Exceções de DNS', perm: 'policy.read', icon: LockOpen, keywords: 'dns unbound liberar bloqueio facebook view exceção' },
    { path: '/protecao', label: 'Proteção', perm: 'security.read', icon: ShieldCheck, keywords: 'conntrack invalid drops' },
    { path: '/qos', label: 'QoS', perm: 'network.read', icon: Gauge, keywords: 'tc qdisc class' },
    { path: '/vpn', label: 'VPN', perm: 'vpn.read', icon: KeyRound, keywords: 'openvpn clientes certificados tun0' },
  ] },
  { id: 'intel', label: 'Intelligence', items: [
    { path: '/sessoes', label: 'Sessões', perm: 'sessions.read', icon: Activity, keywords: 'conntrack fluxos' },
    { path: '/inteligencia', label: 'Top Talkers', perm: 'intel.read', icon: Radar, keywords: 'origens destinos portas inteligência' },
    { path: '/geo', label: 'Geo', perm: 'intel.read', icon: Globe2, keywords: 'país mapa' },
    { path: '/asn', label: 'ASN', perm: 'intel.read', icon: Waypoints, keywords: 'as organização' },
    { path: '/incidentes', label: 'Incidentes', perm: 'audit.read', icon: Flag, keywords: 'drift alertas' },
    { path: '/forense', label: 'Forense', perm: 'audit.read', icon: SearchCode, keywords: 'timeline investigação' },
    { path: '/conformidade', label: 'Conformidade', perm: 'compliance.read', icon: BookCheck, keywords: 'rfc standards matriz' },
  ] },
  { id: 'ops', label: 'Operations', items: [
    { path: '/logs', label: 'Logs', perm: 'system.read', icon: ScrollText, keywords: 'journal telemetria' },
    { path: '/historico', label: 'Histórico', perm: 'policy.read', icon: History, keywords: 'versões comparar' },
    { path: '/aprovacoes', label: 'Aprovações', perm: 'policy.read', icon: GitPullRequestArrow, keywords: 'four eyes' },
  ] },
  { id: 'admin', label: 'Administration', items: [
    { path: '/usuarios', label: 'Usuários', perm: 'users.read', icon: Users },
    { path: '/auditoria', label: 'Auditoria', perm: 'audit.read', icon: FileClock, keywords: 'audit trail' },
    { path: '/sistema', label: 'Sistema', perm: 'system.read', icon: Server, keywords: 'gates appliance recursos preferências tema densidade' },
  ] },
  { id: 'future', label: 'Future', items: [
    { path: '/sdwan', label: 'SD-WAN', perm: 'network.read', icon: Split, future: true },
    { path: '/rede/bonding', label: 'Bonding', perm: 'network.read', icon: NetIcon, future: true },
    { path: '/rede/qualidade', label: 'Qualidade de links', perm: 'network.read', icon: Settings2, future: true },
  ] },
];

/** Lista plana (palette/busca). Itens FUTURE ficam de fora. */
export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items).filter((i) => !i.future);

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
