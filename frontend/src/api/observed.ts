import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, saveBlob } from '../lib/api';
import type {
  AsnRow, ComplianceObs, Drift, GeoRow, NetworkOwnership, Observed, ObservedInterface, ObservedNat, ObservedRoutes, ObservedRuleset,
  ObservedVpn, Ownership, NfWritersView, DriftDiff, CollectorErrorGroup, DriftView, LdapConfig, LdapConfigView, LdapTest, ProtectionView, QosView, VpnAdEvent, VpnAdSession, VpnAdView, FirewallView, HostLogPage, NetworkView, ProbeCatalog, ProdExplain, RankMeta, Sessions, StandardRow, TopResp, Topology, VpnDryRun, NatViewData, ManagedChange, ManagedEvent, ManagedPlan, ManagedRule, ManagedStatus, LinksView, RoutesDoc, RoutesPlan, DnsDoc, DnsPlan, DnsRecent, DnsView } from './types';

const live = { refetchInterval: 10_000 };
export const useInterfaces = () => useQuery({ queryKey: ['obs', 'if'], queryFn: () => api<Observed<ObservedInterface>>('/observed/interfaces'), ...live });
export const useObservedRoutes = () => useQuery({ queryKey: ['obs', 'routes'], queryFn: () => api<ObservedRoutes>('/observed/routes'), staleTime: 30_000 });
export const useRuleset = () => useQuery({ queryKey: ['obs', 'ruleset'], queryFn: () => api<ObservedRuleset>('/observed/ruleset'), staleTime: 30_000 });
export const useObservedNat = () => useQuery({ queryKey: ['obs', 'nat'], queryFn: () => api<Observed<ObservedNat>>('/observed/nat'), staleTime: 30_000 });
export const useNatView = () => useQuery({ queryKey: ['obs', 'natview'], queryFn: () => api<NatViewData>('/observed/nat/view'), staleTime: 30_000, refetchInterval: 60_000 });
export const useNfWriters = () => useQuery({ queryKey: ['obs', 'writers'], queryFn: () => api<NfWritersView>('/observed/writers'), staleTime: 60_000 });
export const useOwnership = () => useQuery({ queryKey: ['obs', 'own'], queryFn: () => api<Ownership>('/observed/ownership'), staleTime: 60_000 });
export const useDrift = () => useQuery({ queryKey: ['obs', 'drift'], queryFn: () => api<Drift>('/observed/drift'), ...live });
export const useObservedVpn = () => useQuery({ queryKey: ['obs', 'vpn'], queryFn: () => api<ObservedVpn>('/observed/vpn'), ...live });
export const useTopology = () => useQuery({ queryKey: ['topology'], queryFn: () => api<Topology>('/topology'), ...live });
export const useNetOwnership = () => useQuery({ queryKey: ['net', 'own'], queryFn: () => api<NetworkOwnership>('/network/ownership'), staleTime: 60_000 });
export const useProbeCatalog = () => useQuery({ queryKey: ['net', 'catalog'], queryFn: () => api<ProbeCatalog>('/network/probe-catalog'), staleTime: 300_000 });
export const useCompliance = () => useQuery({ queryKey: ['compliance', 'obs'], queryFn: () => api<{ items: ComplianceObs[] }>('/compliance/observations'), staleTime: 60_000 });
export const useMatrix = () =>
  useQuery({ queryKey: ['compliance', 'matrix'], queryFn: () => api<{ verified_at: string; statement: string; items: StandardRow[] }>('/compliance/matrix'), staleTime: 600_000 });
export const useTop = (by: 'src' | 'dst' | 'dport' | 'protocol', metric: 'sessions' | 'bytes' = 'sessions') =>
  useQuery({ queryKey: ['intel', 'top', by, metric], queryFn: () => api<TopResp>('/intel/top', { query: { by, metric } }), ...live });
export const useAsn = () => useQuery({ queryKey: ['intel', 'asn'], queryFn: () => api<{ dataset: string; items: AsnRow[]; note?: string } & Partial<RankMeta>>('/intel/asn'), staleTime: 30_000 });
export const useGeo = () =>
  useQuery({ queryKey: ['intel', 'geo'], queryFn: () => api<{ approximate: boolean; dataset: string; modes_available?: string[]; items: GeoRow[] } & Partial<RankMeta>>('/intel/geo'), staleTime: 30_000 });

export interface SessionFilter { limit: number; offset: number; q?: string; protocol?: string; nat?: boolean }
export const useSessions = (f: SessionFilter) =>
  useQuery({ queryKey: ['obs', 'sessions', f], queryFn: () => api<Sessions>('/observed/sessions', { query: { ...f } }), placeholderData: (p) => p, staleTime: 10_000 });

export const useProdExplain = () =>
  useMutation({ mutationFn: (body: Record<string, unknown>) => api<ProdExplain>('/observed/explain', { method: 'POST', body }) });
export interface VpnUserRow { cn: string; name: string; state: 'ativo' | 'revogado' | 'vencido' | string; connected: boolean; real_ip?: string | null; vpn_ip?: string | null; since?: string | null }
export const useVpnUsers = () => useQuery({ queryKey: ['vpn', 'users'], queryFn: () => api<{ users: VpnUserRow[]; prefix: string; remotes: string[]; procedure: string; gate: string }>('/vpn/users'), staleTime: 10_000 });
export const useVpnUserCreate = () =>
  useMutation({ mutationFn: (b: { name: string; reason?: string }) => api<{ created: string }>('/vpn/users', { method: 'POST', body: b }) });
export const useVpnUserRevoke = () =>
  useMutation({ mutationFn: (b: { name: string; reason: string }) => api<{ revoked: string; still_listed_connected?: boolean }>(`/vpn/users/${encodeURIComponent(b.name)}/revoke`, { method: 'POST', body: { reason: b.reason } }) });
export const downloadVpnProfile = async (name: string) => {
  const blob = await api<Blob>(`/vpn/users/${encodeURIComponent(name)}/profile`, { method: 'POST', blob: true });
  saveBlob(blob, `${name.startsWith('InfraMais-') ? name : `InfraMais-${name}`}.ovpn`);
};
export const useVpnDryRun = () =>
  useMutation({ mutationFn: (body: { action: 'create' | 'revoke'; name: string }) => api<VpnDryRun>('/vpn/dry-run', { method: 'POST', body }) });

export const useFirewallView = () => useQuery({ queryKey: ['obs', 'firewall'], queryFn: () => api<FirewallView>('/observed/firewall'), refetchInterval: 30_000, staleTime: 20_000 });
export const useNetworkView = () => useQuery({ queryKey: ['obs', 'network'], queryFn: () => api<NetworkView>('/observed/network'), refetchInterval: 30_000 });
export const useDriftView = () => useQuery({ queryKey: ['obs', 'drift', 'full'], queryFn: () => api<DriftView>('/observed/drift'), refetchInterval: 30_000 });
export const useCollectorErrors = () => useQuery({ queryKey: ['obs', 'collector-errors'], queryFn: () => api<{ items: CollectorErrorGroup[]; collector_state: string }>('/observability/collector-errors'), staleTime: 30_000 });
export interface HostLogFilter { unit?: string; max_priority?: number; since_minutes?: number; q?: string; before_us?: number; limit?: number }
export const useHostLogs = (f: HostLogFilter, live: boolean) =>
  useQuery({ queryKey: ['logs', 'host', f], queryFn: () => api<HostLogPage>('/logs/host', { query: { ...f } }), refetchInterval: live ? 10_000 : false, placeholderData: (p) => p });
export const useHostLogUnits = () => useQuery({ queryKey: ['logs', 'host', 'units'], queryFn: () => api<{ items: { unit: string; count: number; errors: number }[] }>('/logs/host/units'), staleTime: 60_000 });
export const useVpnAd = () => useQuery({ queryKey: ['vpn', 'ad'], queryFn: () => api<VpnAdView>('/vpn/ad'), refetchInterval: 15_000 });
export const useVpnAdHistory = (user: string | undefined, sinceHours: number) =>
  useQuery({ queryKey: ['vpn', 'ad', 'hist', user, sinceHours], queryFn: () => api<{ events: VpnAdEvent[]; sessions: VpnAdSession[] }>('/vpn/ad/history', { query: { user, since_hours: sinceHours } }), refetchInterval: 30_000 });
export const useVpnAdDisconnect = () =>
  useMutation({ mutationFn: (b: { user: string; reason: string }) => api<{ disconnected: string }>(`/vpn/ad/sessions/${encodeURIComponent(b.user)}/disconnect`, { method: 'POST', body: { reason: b.reason } }) });
export const useProtection = () => useQuery({ queryKey: ['obs', 'protection'], queryFn: () => api<ProtectionView>('/observed/protection'), refetchInterval: 15_000 });
export const useQos = () => useQuery({ queryKey: ['obs', 'qos'], queryFn: () => api<QosView>('/observed/qos'), refetchInterval: 30_000 });
export const useLdapConfig = () => useQuery({ queryKey: ['vpn', 'ad', 'ldap'], queryFn: () => api<LdapConfigView>('/vpn/ad/ldap') });
export const useLdapTest = () => useMutation({ mutationFn: () => api<LdapTest>('/vpn/ad/ldap/test', { method: 'POST' }) });
export const useLdapSaveConfig = () => useMutation({ mutationFn: (c: LdapConfig) => api<{ ok: boolean }>('/vpn/ad/ldap/config', { method: 'PUT', body: c }) });
export const useLdapSavePassword = () => useMutation({ mutationFn: (password: string) => api<{ ok: boolean; state: string; set_at?: string }>('/vpn/ad/ldap/password', { method: 'PUT', body: { password } }) });

export interface VpnHistSession { user: string; real_ip: string; real: string; vpn_ip: string | null; start_us: number; end_us: number | null; duration_s: number | null; end_reason?: string; open?: boolean; end_unknown?: boolean; rx?: number | null; tx?: number | null }
export interface VpnHistory { collected_at: string | null; since_hours: number; sessions: VpnHistSession[]; total_sessions: number; users: { user: string; sessions: number; seconds: number; last_start_us: number; ips: string[] }[]; rejected: { ts_us: number; user: string | null; real: string; reason: string }[]; first_event_us: number | null; reconciled_with_status: boolean; note: string }
export const useVpnHistory = (since_hours: number, user: string) =>
  useQuery({ queryKey: ['vpn', 'history', since_hours, user], queryFn: () => api<VpnHistory>('/vpn/history', { query: { since_hours, user: user || undefined, limit: 2000 } }), staleTime: 60_000, placeholderData: (p) => p });

export interface TrafficHistory { hours: number; bucket_s: number; ifname: string | null; oldest_sample: string | null; retention_days: number;
  points: { t: number; rx: number | null; tx: number | null; rx_peak: number | null; tx_peak: number | null; samples: number }[]; conntrack: { t: number; avg: number; peak: number }[] }
export const useTrafficHistory = (hours: number, iface: string | null, enabled: boolean) =>
  useQuery({ queryKey: ['history', 'traffic', hours, iface], queryFn: () => api<TrafficHistory>('/history/traffic', { query: { hours, iface: iface ?? undefined } }),
    enabled, refetchInterval: enabled ? (hours <= 1 ? 30_000 : 120_000) : false, placeholderData: (p) => p });

export const useAcceptBaseline = () =>
  useMutation({ mutationFn: (b: { scope: 'ruleset' | 'routing'; expected_hash: string; reason: string }) => api<{ accepted: string; request_id: string }>('/observed/drift/accept', { method: 'POST', body: b }) });
export const useAcceptStatus = (scope: 'ruleset' | 'routing', enabled: boolean) =>
  useQuery({ queryKey: ['obs', 'drift', 'accept', scope], queryFn: () => api<{ pending: boolean; last_result: { ok: boolean; error?: string; groups_accepted?: number; by?: string; request_id?: string } | null }>(`/observed/drift/accept/${scope}`), enabled, refetchInterval: enabled ? 5_000 : false });

export interface TrafficAll { hours: number; bucket_s: number; interfaces: Record<string, { points: { t: number; rx: number | null; tx: number | null }[]; rx_peak: number; tx_peak: number; rx_bytes_est: number; tx_bytes_est: number; coverage: number }> }
export const useTrafficAll = (hours: number) =>
  useQuery({ queryKey: ['history', 'all', hours], queryFn: () => api<TrafficAll>('/history/traffic/all', { query: { hours } }), refetchInterval: hours <= 1 ? 30_000 : 120_000, placeholderData: (p) => p });

export interface VersionItem { ts: string; hash: string; file: string; bytes: number; lines: number; rules: number; note: string | null; current: boolean; baseline: boolean;
  writers: { exe: string | null; parent_exe: string | null; launched_by: string | null; login_user: string | null; changes: number; tables: string[] }[] }
export const useVersions = (scope: 'ruleset' | 'routing') =>
  useQuery({ queryKey: ['history', 'versions', scope], queryFn: () => api<{ items: VersionItem[]; note: string; kernel_audit_available: boolean }>('/history/versions', { query: { scope } }), refetchInterval: 60_000 });
export const useVersionDiff = (scope: 'ruleset' | 'routing', a: string | null, b: string | null) =>
  useQuery({ queryKey: ['history', 'diff', scope, a, b], queryFn: () => api<{ diff: DriftDiff; identical: boolean; summary: Record<string, number> }>('/history/versions/diff', { query: { scope, a: a!, b: b! } }), enabled: !!a && !!b && a !== b });

/* ---- regras do painel (escrita em produção) ---- */
export const useManaged = () => useQuery({
  queryKey: ['managed'], queryFn: () => api<ManagedStatus>('/managed/rules'), retry: false,
  refetchInterval: (q) => (q.state.data?.pending ? 3_000 : 30_000),
});
export const useManagedHistory = () => useQuery({ queryKey: ['managed', 'hist'], queryFn: () => api<{ events: ManagedEvent[] }>('/managed/history'), staleTime: 10_000 });
export const useManagedPlan = () => useMutation({ mutationFn: (rules: ManagedRule[]) => api<ManagedPlan>('/managed/plan', { method: 'POST', body: { rules } }) });
function useManagedAction<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => { void qc.invalidateQueries({ queryKey: ['managed'] }); void qc.invalidateQueries({ queryKey: ['obs'] }); void qc.invalidateQueries({ queryKey: ['links'] }); void qc.invalidateQueries({ queryKey: ['dnsexc'] }); } });
}
export const useManagedApply = () => useManagedAction((v: { rules: ManagedRule[]; reason: string }) =>
  api<{ tx: string; deadline: number; confirm_s: number; changes: ManagedChange[] }>('/managed/apply', { method: 'POST', body: v }));
export const useManagedConfirm = () => useManagedAction((tx: string) => api(`/managed/confirm/${tx}`, { method: 'POST' }));
export const useManagedRollback = () => useManagedAction((tx: string) => api(`/managed/rollback/${tx}`, { method: 'POST' }));

/* ---- rotas e dois links ---- */
export const useLinks = () => useQuery({ queryKey: ['links'], queryFn: () => api<LinksView>('/network/links'), refetchInterval: 10_000, retry: false });
export const useRoutesPlan = () => useMutation({ mutationFn: (doc: RoutesDoc) => api<RoutesPlan>('/managed/routes/plan', { method: 'POST', body: { doc } }) });
export const useRoutesApply = () => useManagedAction((v: { doc: RoutesDoc; reason: string }) =>
  api<{ tx: string; deadline: number }>('/managed/routes/apply', { method: 'POST', body: v }));
export const useFailover = () => useManagedAction((v: { state: 'backup' | 'primary'; reason: string }) =>
  api<{ on_backup: boolean }>('/network/links/failover', { method: 'POST', body: v }));

/* ---- exceções de DNS por origem ---- */
export const useDnsExceptions = () => useQuery({ queryKey: ['dnsexc'], queryFn: () => api<DnsView>('/dns/exceptions'), refetchInterval: 15_000, retry: false });
export const useDnsRecent = (src: string | null) => useQuery({
  queryKey: ['dnsexc', 'recent', src], queryFn: () => api<DnsRecent>('/dns/exceptions/recent', { query: { src: src! } }), enabled: !!src, staleTime: 15_000, retry: false });
export const useDnsPlan = () => useMutation({ mutationFn: (doc: DnsDoc) => api<DnsPlan>('/managed/dns/plan', { method: 'POST', body: { doc } }) });
export const useDnsApply = () => useManagedAction((v: { doc: DnsDoc; reason: string }) =>
  api<{ tx: string; deadline: number }>('/managed/dns/apply', { method: 'POST', body: v }));
