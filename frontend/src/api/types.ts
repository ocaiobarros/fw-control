// Types mirror backend/fwcontrol (model.py, network.py, api/*.py). Backend is authoritative.
export type Source = 'OBSERVED' | 'CANDIDATE';
export type Severity = 'ERROR' | 'WARNING' | 'INFO';

/* ------------------------------------------------------------------ auth / system */
export interface SessionUser {
  user_id: string;
  username: string;
  display_name: string;
  roles: string[];
  permissions?: string[];
  must_change_password: boolean;
  mfa_enrolled: boolean;
  mfa_enroll_required: boolean;
  mode?: string;
  gate?: string;
  client_ip?: string;
}
export interface LoginResponse { user: SessionUser; csrf: string }
export interface SystemInfo {
  product: string; version: string; mode: string; gate: string;
  gates: Record<string, boolean>; networking_gates: Record<string, boolean>;
  site_id: string; node_id: string; hostname: string; licensing: string;
  gate_catalog?: { name: string; group: string; phase: 'CURRENT' | 'FUTURE'; authorized: boolean; state: 'AUTHORIZED' | 'NOT_AUTHORIZED' | 'FUTURE'; note?: string }[];
}
export type HealthState = 'OPERATIONAL' | 'ATTENTION' | 'DEGRADED' | 'CRITICAL' | 'UNKNOWN';
export interface HealthCheck { name: string; ok: boolean | null; detail?: string | null; critical?: boolean; advisory?: boolean; informational?: boolean }
export type HealthDimension = 'data_plane' | 'manageability' | 'observability' | 'control_plane';
export interface Health {
  overall: HealthState;
  subsystems: Record<string, { state: HealthState; checks: HealthCheck[] }>;
  dimensions?: Record<HealthDimension, HealthState>;
  evaluated_at: string;
}
export interface JournalStatus {
  segments: number; allocated_bytes: number; hard_cap_bytes: number; pressure: string; paused: boolean;
  cursors: Record<string, [number, number]>; recent_gaps: { ts: string; consumer: string; reason: string }[];
}
export interface HistoryStatus { backend: string; retention_days: number; shed: boolean; clickhouse: string; path_free_bytes: number; reserve_bytes: number }
export interface Resources {
  conntrack: { count: number; max: number } | null;
  load: number[]; cpus: number | null;
  mem: { total: number | null; available: number | null };
  disk: { total: number; free: number; reserve_bytes: number; within_reserve: boolean };
  journal: JournalStatus; history: HistoryStatus;
  breakers: Record<string, 'ON' | 'SHED'>;
}
export interface JournalView { journal: JournalStatus; history: HistoryStatus; gaps: { ts: string; consumer: string; reason: string }[] }
export interface LabStatus { available: boolean; reason: string; missing_modules: string[]; hard_stops: string[]; external_lab: string }

/* ------------------------------------------------------------------ observed */
export interface ObservedInterface {
  name: string; kind: string | null; state: string | null; mtu: number | null; mac: string | null; flags: string[];
  parent: string | null; vlan_id: number | null; ipv4: string[]; ipv6: string[];
  rx_bytes: number | null; tx_bytes: number | null; rx_errors: number | null; tx_errors: number | null;
  rx_dropped: number | null; tx_dropped: number | null; rx_bps: number | null; tx_bps: number | null;
  rx_pps: number | null; tx_pps: number | null; speed_mbps: number | null; duplex: string | null; speed_note?: string | null;
}
export interface Observed<T> { source: Source; collected_at?: string | null; items: T[] }
export interface ObservedRoute { family: 4 | 6; table: string | number; dst: string; gateway: string | null; dev: string | null; proto: string | null; metric: number | null; type: string; scope?: string | null; prefsrc?: string | null; flags?: string[] }
export interface ObservedRule { family: 4 | 6; priority: number; selector: Record<string, string>; action: string; table: string | number | null }
export interface ObservedRoutes extends Observed<ObservedRoute> { rules: ObservedRule[] }
export interface ImportedRule {
  table: string; family: string; chain: string; handle: number | null; position: number; source_syntax: string;
  verdict: string | null; nat: Record<string, unknown> | null; comment: string | null;
  counter: { packets: number; bytes: number } | null; confidence: number;
  status: 'MANAGED_CANDIDATE' | 'OPAQUE_UNMANAGED'; unsupported: string[];
}
export interface ImportedChain { name: string; hook: string | null; type: string | null; prio: number | null; policy: string | null; rules: ImportedRule[] }
export interface ImportedTable { family: string; name: string; owner: string; manager: string; chains: ImportedChain[] }
export interface RulesetSummary {
  tables: number; rules: number; managed_candidates: number; opaque: number; owners: string[];
  ownership: string; conflict: string | null; shared_hooks: Record<string, string[]>;
}
export interface ObservedRuleset { source: Source; collected_at?: string; tables: ImportedTable[]; summary: RulesetSummary }
export interface ObservedNat { table: string; family: string; chain: string; hook: string | null; prio: number | null; kind: string; match: string; translate: Record<string, unknown>; owner: string; status: string; packets: number | null }
export interface Session {
  family: string; protocol: string; timeout: number; state: string | null; flow_state: string;
  src: string; dst: string; sport: string | null; dport: string | null; packets: number | null; bytes: number | null;
  reply: { src?: string; dst?: string; sport?: string; dport?: string }; nat: { type: string; to: string } | null; mark?: string | null;
}
export interface Sessions extends Observed<Session> { total: number; note?: string; accounting?: Accounting }
/** nf_conntrack_acct: OFF/UNKNOWN => bytes NOT AVAILABLE (null), nunca 0. */
export interface Accounting {
  state: 'ON' | 'OFF' | 'UNKNOWN'; source: string; sysctl_value: string | null; bytes_available: boolean; sessions_available: boolean;
  flows_with_counters: number; flows_sampled: number; message: string | null;
}
export interface RankMeta { metric_requested: 'sessions' | 'bytes'; metric: 'sessions' | 'bytes'; metrics_available: ('sessions' | 'bytes')[]; accounting: Accounting; warning: string | null }
export interface Ownership { source: Source; classification: string; conflict: string | null; managers: string[]; shared_hooks: Record<string, string[]>; dormant: string[] }
export interface Drift { source: Source; collected_at?: string; state: 'IN_SYNC' | 'DRIFT_DETECTED' | 'UNKNOWN'; current_sha256?: string; baseline_sha256?: string }
export interface VpnClient { common_name: string; real_address: string; virtual_address: string; bytes_received: number; bytes_sent: number; connected_since: string; cipher: string | null }
export interface VpnCert { common_name: string; status: string; expires: string | null; revoked_at: string | null; serial: string }
export interface ObservedVpn { source: Source; collected_at?: string; view?: VpnFullView; openvpn: { clients: VpnClient[]; certificates: VpnCert[] }; procedure: string; gate: string }
export interface ExplainStep { table: string; chain: string; handle: number | null; rule: string; owner: string; result: string; detail: string }
export interface ExplainChain { base_chain: string; priority: number; owner: string; verdict: string; steps: ExplainStep[] }
export interface ExplainStage {
  stage: string; hook?: string; type?: string; verdict?: string; nat?: Record<string, unknown> | null; uncertain?: boolean;
  chains?: ExplainChain[]; decision?: string; route?: Record<string, unknown> | null; trace?: string[];
}
export interface ProdExplain { source: Source; kernel_touched: false; final: string; uncertain: boolean; egress?: string; dnat?: string; snat?: string; stages: ExplainStage[] }
export interface TopKey { key: string; sessions: number; bytes: number | null }
export interface TopResp extends RankMeta { by: string; collected_at?: string; items: TopKey[] }
export interface AsnRow { asn: number; org: string; country: string; sessions: number; bytes: number | null }
export interface GeoRow { country: string; sessions: number; bytes: number | null; allow?: number; block?: number; threat?: number }
export interface TopologyNodeT { id: string; type: string; label: string; data: Record<string, unknown> }
export interface TopologyEdgeT { id: string; source: string; target: string; data: { bps: number | null; pps: number | null; drops: number | null; health: string; sessions?: number | null } }
export interface Topology { source: Source; nodes: TopologyNodeT[]; edges: TopologyEdgeT[] }
export type ComplianceState = 'PASS_OBSERVED' | 'PASS_BEHAVIORAL' | 'POTENTIAL_DEVIATION' | 'UNKNOWN' | 'NOT_APPLICABLE' | 'NOT_OBSERVED';
export interface ComplianceObs {
  id: string; family: string; standard: string; section: string; requirement: string; state: ComplianceState;
  observed: string; evidence: Record<string, unknown>; impact: string; classification: string; lab_test: string | null; production_change: 'NONE';
}
export interface StandardRow {
  standard: string; kind: string; title: string; rfc_status: string | null; bcp_std: string; obsoletes: string[]; obsoleted_by: string[];
  updated_by: string[]; current_reference: string; priority: string; family: string; feature: string; applicable: string; why: string;
  section: string; requirement: string; implementation: string; test: string; production_observation: string; status: string; notes: string;
}
export interface TimelineItem { ts: string; kind: string; source: string; summary: string; data: Record<string, unknown> }
export interface NetworkOwnership { network_manager: string; classification: string; conflict: string; routing_owners: string[]; route_protocols: string[]; dormant: string[] }
export interface ProbeCatalogItem { provider: string; service: string; source: string; last_updated: string | null; fqdns: string[]; ips?: string[]; ports: number[]; protocol: string | null; probe_type: string | null; verification_status: string; measures?: string }
export interface ProbeCatalog { note: string; probes_authorized: boolean; items: ProbeCatalogItem[] }
export interface VpnDryStep { order: number; description: string; command: string; files: string[]; effect: string }
export interface VpnDryRun { executed: false; possible: boolean; cn: string; reason?: string; current_status?: string | null; procedure_source?: string; gate?: string; steps: VpnDryStep[] }

/* ------------------------------------------------------------------ users / audit */
export interface Roles { roles: Record<string, string[]>; order: string[]; levels: Record<string, number> }
export interface User {
  id: string; username: string; display_name: string; roles: string[]; disabled: boolean; expires_at: string | null;
  mfa_enrolled: boolean; must_change_password: boolean; break_glass: boolean; created_at: string; updated_at: string;
}
export interface AuditItem { id: number; ts: string; actor: string; source_ip: string | null; proxy_ip?: string | null; session: string | null; action: string; target: string | null; before: string | null; after: string | null; result: string; reason: string | null; approver: string | null }
export interface AuditPage { total: number; items: AuditItem[] }
export interface AuditVerify { ok: boolean; checked: number; head?: string; broken_at?: number; note: string }

/* ------------------------------------------------------------------ canonical model */
export interface PortRange { start: number; end: number }
export interface Zone { id: string; name: string; description: string; interfaces: string[]; antispoof: 'OFF' | 'LOOSE' | 'STRICT' | 'POLICY_BASED' }
export type AddrKind = 'HOST' | 'NETWORK' | 'RANGE' | 'FQDN' | 'ASN' | 'GEO';
export interface AddressObject { id: string; name: string; kind: AddrKind; value: string; description: string }
export interface AddressGroup { id: string; name: string; members: string[]; description: string }
export type Proto = 'TCP' | 'UDP' | 'ICMP' | 'ICMPV6' | 'PROTO';
export interface ServiceObject { id: string; name: string; protocol: Proto; ports: PortRange[]; src_ports: PortRange[]; icmp_types: string[]; proto_number: number | null; description: string }
export interface ServiceGroup { id: string; name: string; members: string[]; description: string }
export type Action = 'ACCEPT' | 'DROP' | 'REJECT' | 'LOG' | 'RATE_LIMIT';
export interface Schedule { days: number[]; start: string; end: string }
export interface FirewallPolicy {
  id: string; name: string; enabled: boolean; src_zones: string[]; dst_zones: string[]; src_addrs: string[]; dst_addrs: string[];
  services: string[]; schedule: Schedule | null; action: Action; rate_limit: { rate: number; per: string; burst: number } | null;
  log: boolean; nat_behavior: string; qos_class: 'PROTECTED' | 'NORMAL' | 'CONSTRAINED' | null; security_profile: string | null;
  description: string; tags: string[]; owner: string; created_by: string; modified_by: string; created_at: string; updated_at: string;
}
export type NatKind = 'SNAT' | 'MASQUERADE' | 'DNAT' | 'PORT_FORWARD' | 'ONE_TO_ONE' | 'REDIRECT';
export interface NatRule {
  id: string; name: string; enabled: boolean; kind: NatKind; family: 4 | 6; in_zones: string[]; out_zones: string[];
  src_addrs: string[]; dst_addrs: string[]; service: string | null; translate_addr: string | null; translate_port: number | null;
  hairpin_zones: string[]; description: string; tags: string[];
}
export interface Route { id: string; dst: string; dev: string | null; gateway: string | null; table: string; metric: number }
export interface ManagementAccess { zone: string; service: string; src_addrs: string[] }
export interface Settings {
  input_default: 'DROP' | 'REJECT' | 'ACCEPT'; forward_default: 'DROP' | 'REJECT' | 'ACCEPT'; output_default: 'DROP' | 'ACCEPT';
  drop_invalid: boolean; icmpv6_essentials: boolean; icmpv4_essentials: boolean; log_rate_per_second: number; log_default_drop: boolean;
  management: ManagementAccess[]; interface_addresses: Record<string, string[]>;
}
export type LinkType = 'FIBER' | 'ETHERNET_TRANSIT' | 'PPPoE' | 'CABLE' | 'DSL' | 'STARLINK' | 'LTE' | '5G' | 'RADIO' | 'SATELLITE' | 'OTHER';
export interface WanLink {
  id: string; name: string; interface: string; provider: string; description: string; link_type: LinkType;
  ipv4_mode: 'DHCP' | 'STATIC' | 'PPPOE' | 'NONE'; ipv4_address: string | null; ipv4_gateway: string | null; additional_blocks: string[];
  ipv6_mode: 'NONE' | 'SLAAC' | 'DHCPV6' | 'DHCPV6_PD' | 'STATIC'; ipv6_addresses: string[]; ipv6_gateway: string | null; delegated_prefix: string | null;
  mtu: number; mss_policy: 'AUTO' | 'DISABLED' | 'CUSTOM'; mss_value: number | null; link_speed_mbps: number | null;
  down_mbps: number; up_mbps: number; cost: number; metered: boolean; priority: number; weight: number | null;
  health_profile: string | null; failover_group: string | null; lb_group: string | null; nat_policy: 'MASQUERADE' | 'SNAT_POOL' | 'NONE';
  enabled: boolean; maintenance: boolean; drain: boolean; manual_override: boolean;
}
export interface Hysteresis { fail_threshold: number; success_threshold: number; hold_down_s: number; recovery_delay_s: number; min_stable_s: number; flap_limit: number; flap_window_s: number }
export interface LinkGroup {
  id: string; name: string; kind: 'FAILOVER' | 'LOAD_BALANCE' | 'SDWAN'; members: string[];
  mode: 'STATIC_PRIORITY' | 'DYNAMIC_QUALITY'; lb_method: 'WEIGHTED_PER_FLOW' | 'ECMP' | 'POLICY_BASED' | 'APPLICATION_AWARE'; hysteresis: Hysteresis;
}
export interface Vlan { id: string; name: string; parent: string; vlan_id: number; mtu: number; zone: string | null; ipv4: string | null; ipv6: string | null; dhcp: boolean; description: string }
export interface Trunk { id: string; name: string; interface: string; allowed: string[]; native_vlan: number | null }
export interface LanNetwork {
  id: string; name: string; interface: string; vlan_id: number | null; zone: string | null; ipv4_cidr: string | null; ipv6_prefix: string | null;
  mtu: number; dhcp_mode: 'NONE' | 'SERVER' | 'RELAY'; ra_mode: 'NONE' | 'SLAAC' | 'STATEFUL' | 'SLAAC_RDNSS'; dns_mode: 'FIREWALL' | 'UPSTREAM' | 'CUSTOM'; description: string;
}
export type BondMode = 'active-backup' | '802.3ad' | 'balance-xor' | 'balance-rr' | 'broadcast' | 'balance-tlb' | 'balance-alb';
export interface Bond { id: string; name: string; members: string[]; mode: BondMode; mtu: number }
export interface Probe { kind: 'ICMP' | 'TCP_CONNECT' | 'DNS_QUERY' | 'HTTPS_HEAD' | 'UDP'; target: string; port: number | null; query_name: string | null; expected_status: number | null; timeout_ms: number; weight: number; role: 'GATEWAY' | 'INTERNET' | 'DNS' | 'SERVICE' }
export interface ProbeSet { id: string; name: string; probes: Probe[]; quorum_up: number; quorum_degraded: number; interval_s: number; jitter_pct: number }
export type Steering = 'BEST_QUALITY' | 'LOW_LATENCY' | 'LOW_LOSS' | 'LOW_JITTER' | 'CHEAPEST' | 'HIGH_BANDWIDTH' | 'MOST_STABLE' | 'SPECIFIC_WAN' | 'WAN_GROUP';
export interface QualityProfile { id: string; name: string; max_latency_ms: number; max_loss_pct: number; max_jitter_ms: number; min_availability_pct: number; steering: Steering; weights: Record<string, number> }
export interface SdwanPolicy {
  id: string; name: string; enabled: boolean; src_zones: string[]; src_addrs: string[]; dst_addrs: string[]; services: string[];
  profile: string | null; preference: Steering; specific_link: string | null; group: string | null; fallback: string[]; description: string;
}
export interface ConfigDocument {
  schema_version: number; site_id: string; node_id: string;
  zones: Zone[]; address_objects: AddressObject[]; address_groups: AddressGroup[]; services: ServiceObject[]; service_groups: ServiceGroup[];
  policies: FirewallPolicy[]; nat: NatRule[]; routes: Route[]; settings: Settings;
  wan_links: WanLink[]; link_groups: LinkGroup[]; vlans: Vlan[]; trunks: Trunk[]; lan_networks: LanNetwork[]; bonds: Bond[];
  probe_sets: ProbeSet[]; quality_profiles: QualityProfile[]; sdwan_policies: SdwanPolicy[];
}
export type CollectionName =
  | 'zones' | 'address_objects' | 'address_groups' | 'services' | 'service_groups' | 'policies' | 'nat' | 'routes'
  | 'wan_links' | 'link_groups' | 'vlans' | 'trunks' | 'lan_networks' | 'bonds' | 'probe_sets' | 'quality_profiles' | 'sdwan_policies';
export type CollectionItem<C extends CollectionName> = ConfigDocument[C][number];

/* ------------------------------------------------------------------ candidate config */
export type ConfigState = 'OBSERVED' | 'IMPORTED' | 'CANDIDATE' | 'STAGED' | 'RUNNING' | 'LAST_KNOWN_GOOD' | 'ROLLED_BACK' | 'FAILED';
export interface Finding { severity: Severity; code: string; message: string; object_id: string | null; related: string[] }
export interface ValidationReport { ok: boolean; syntax: 'PASS' | 'FAIL' | 'NOT_RUN'; syntax_output: string; counts: Record<Severity, number>; findings: Finding[] }
export interface ConfigVersion {
  id: string; state: ConfigState; parent_id: string | null; name: string; comment: string; author: string; created_at: string; updated_at: string;
  revision: number; base_observed_sha: string | null; target: string | null; validation_ok: boolean | null; observed_changed_since_creation: boolean;
  document?: ConfigDocument; validation?: ValidationReport | null;
}
export interface MutationView extends ConfigVersion { item?: Record<string, unknown>; old_order?: string[]; new_order?: string[]; applied?: false }
export interface HumanDiffLine { op: '+' | '-' | '~'; collection: string; text: string; old_order?: string[]; new_order?: string[] }
export interface DiffResult { against: string | null; pending_changes: number; human: HumanDiffLine[]; technical: string }
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type LockoutDecision = 'OK' | 'UNVERIFIED' | 'HIGH_RISK' | 'BLOCK_APPLY';
export interface LockoutPath { kind: string; client: string; preserved: boolean | null; via: string; matched?: string }
export interface RiskResult {
  risk: { level: RiskLevel; score: number; reasons: string[]; changes: number };
  management: { web_client: string; ssh_sessions: number; lockout: { decision: LockoutDecision; paths: LockoutPath[] }; break_glass: string };
}
export interface Rendered { text: string; warnings: string[]; rule_count: number; applied: false }
export interface NetworkPlan { applied: false; gate: string; iproute2: string[]; nft: string[]; notes: string[] }
export interface RankingItem {
  link_id: string; name: string; provider: string; state: string; score: number | null; components: Record<string, number | null> | null;
  within_thresholds: boolean | null; latency_ms: number | null; jitter_ms: number | null; loss_pct: number | null; availability_pct: number | null;
  capacity_down_mbps: number; capacity_up_mbps: number; cost: number; metered: boolean; rank: number;
}
export interface Ranking { profile: string; measured: boolean; items: RankingItem[]; note?: string }
export interface SteeringCandidate { name: string; score: number | null; latency_ms: number | null; jitter_ms: number | null; loss_pct: number | null; state: string; eligible: boolean; why: string }
export interface SteeringExplain {
  source: Source; selected_link: string | null; selected_link_id?: string; policy: string | null; profile: string; preference: string;
  routing_table?: string; nexthop?: string; egress_interface?: string; nat?: string; flow_stickiness?: string; reason: string;
  candidates: SteeringCandidate[]; measured: boolean;
}
export interface SimStep { stage: string; result: string; detail: string }
export interface SimResult {
  source: Source; kernel_touched: false; final_action: string; reason: string; ingress_zone: string | null; egress_zone: string | null;
  egress_iface: string | null; route: string | null; chain: string | null; matched_policy_id: string | null; matched_policy_name: string | null;
  rule_tag: string | null; dnat: string | null; snat: string | null; qos_class: string | null; security_profile: string | null; logged: boolean; steps: SimStep[];
}
export interface PacketInput {
  src: string; dst: string; proto: 'TCP' | 'UDP' | 'ICMP' | 'ICMPV6'; dport: number; sport?: number; icmp_type?: string | null;
  in_iface?: string; in_zone?: string; ct_state?: 'new' | 'established' | 'related' | 'invalid';
}
export interface ApprovalComment { author: string; body: string; created_at: string }
export interface Approval {
  id: string; version_id: string; target: string; requested_by: string; approved_by: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'APPLIED' | 'EXPIRED'; reason: string | null; created_at: string; decided_at: string | null; comments: ApprovalComment[];
}
/** Apply state machine (§381). The UI only renders states reported by the backend. */
export type ApplyState =
  | 'PRECHECK' | 'VALIDATING' | 'SIMULATING' | 'MANAGEMENT_SAFETY_CHECK' | 'BACKUP' | 'STAGING' | 'APPLYING'
  | 'VERIFYING' | 'WAITING_CONFIRMATION' | 'COMMITTED' | 'ROLLING_BACK' | 'RESTORED' | 'FAILED';
export interface ApplyTimelineEntry { ts: number | string; state: ApplyState; ok: boolean; detail: string }
export interface ApplyResponse { tx?: string; result: string; stage?: string; rollback_in_s?: number; watchdog?: string; timeline?: ApplyTimelineEntry[] }

/* ------------------------------------------------------------------ firewall (visão operacional observada) */
export type FwKind = 'filter' | 'nat' | 'mangle' | 'raw';
export interface FwRule {
  id: string; order: number; chain_order?: number; chain_rank: number; kind: FwKind;
  usage?: 'ACTIVE' | 'UNUSED' | 'NOT_ENOUGH_DATA' | 'NO_COUNTER' | 'NOT_OBSERVED'; last_hit?: number | null; observed_s?: number | null; family: string; table: string; chain: string; hook: string | null;
  base_chain: boolean; handle: number | null; action: string; target: string | null; rate_limited: boolean; logs: boolean;
  proto: string | null; src: string[]; sport: string[]; dst: string[]; dport: string[]; iif: string[]; oif: string[]; ct_state: string[]; other: string[];
  nat: { type: string; to_addr: string | null; to_port: string | null } | null;
  packets: number | null; bytes: number | null; counter_present: boolean; comment: string | null;
  status: 'MANAGED_CANDIDATE' | 'OPAQUE_UNMANAGED'; confidence: number; unsupported: string[]; manager: string; owner: string; raw: string; origin_evidence?: string;
}
export interface FwChain {
  rank: number; family: string; table: string; chain: string; hook: string | null; type: string | null; prio: number | null; policy: string | null;
  manager: string; owner: string; rules: number; kind: FwKind; referenced_by: string[];
}
export interface FwPolicy { hook: 'input' | 'forward' | 'output'; effective: 'ACCEPT' | 'DROP'; implicit: boolean; chains: { family: string; table: string; chain: string; prio: number | null; policy: string | null; manager: string }[] }
export interface FwSet { family: string; table: string; name: string; type: string | string[] | null; flags: string[]; timeout: number | null; elements: string[]; count: number; manager: string }
export interface FirewallView {
  source: Source; collected_at: string | null; mode: string; ipset?: 'in_use' | 'not_loaded' | 'NOT_OBSERVED'; chains: FwChain[]; rules: FwRule[]; policies: FwPolicy[]; sets: FwSet[]; interfaces: string[]; usage_basis?: { unused_min_s: number; resolution_s: number; note: string };
  summary: { tables: number; rules: number; opaque: number; ownership: string; conflict: string | null; owners: string[]; raw_tables: number };
}

/* ------------------------------------------------------------------ VPN (OpenVPN observada, metadados públicos) */
export interface VpnSession { common_name: string; real_address: string; virtual_address: string; bytes_received: number; bytes_sent: number; connected_since: string; cipher: string | null }
export interface VpnCertView { common_name: string; serial: string; status: 'VALID' | 'EXPIRING' | 'EXPIRED' | 'REVOKED'; expires: string | null; revoked_at: string | null; days_left: number | null; in_crl: boolean | null; usage: 'client' | 'server'; crl_reason: string | null; issuer: string | null }
export interface VpnClientView { common_name: string; serial: string; certificate_status: string; status: 'ACTIVE' | 'OFFLINE' | 'REVOKED' | 'EXPIRED' | 'EXPIRING'; expires: string | null; days_left: number | null; revoked_at: string | null; sessions: VpnSession[]; issued: string | null; last_connection: string | null }
export interface X509Meta { subject: string | null; issuer: string | null; serial: string | null; not_before: string | null; not_after: string | null; signature_algorithm: string | null; public_key_algorithm: string | null; key_bits: number | null; curve: string | null; is_ca: boolean; key_usage: string | null; fingerprint_sha256: string | null }
export interface CrlMeta { issuer: string | null; last_update: string | null; next_update: string | null; crl_number: string | null; revoked: { serial: string; revoked_at: string | null; reason: string | null }[] }
export interface VpnServerMeta { directives: { name: string; value: string }[]; secrets_present: string[]; port: string | null; proto: string | null; dev: string | null; topology: string | null; network: string | null; pushed_routes: string[]; pushed_dns: string[]; redirect_gateway: boolean; data_ciphers: string[]; tls_version_min: string | null; max_clients: string | null; management: string | null; crl_verify: boolean }
export interface VpnFullView {
  unit_state: string | null; server: VpnServerMeta | null; server_certificate_cn: string | null; ca: X509Meta | null; crl: CrlMeta | null;
  sessions: VpnSession[] | null; clients: VpnClientView[]; certificates: VpnCertView[]; revocations: { common_name: string; serial: string; revoked_at: string | null; reason: string | null; in_crl: boolean | null }[];
  pki: { ca_days_left: number | null; crl_days_left: number | null; valid: number; expiring: number; expired: number; revoked: number; revoked_missing_from_crl: string[] }; expiring_threshold_days: number;
}

/* ------------------------------------------------------------------ rede inferida (zonas/WAN/LAN) */
export interface NetZone { name: string; interfaces: string[]; prefixes: string[]; evidence: string[]; inferred: true }
export interface NetWan { interface: string; admin_up: boolean; carrier: boolean; status: 'UP' | 'DOWN'; down_reason: string | null; addresses: string[]; gateway?: string | null; default_route?: boolean; address_source?: string; mtu: number | null; metric?: number | null; legacy_link_watch?: boolean; gateway_neighbor?: { state: string; mac: string | null } | null }
export interface NetInternal { interface: string; cidr: string; gateway_local: string; zone: string; vlan_id: number | null; dns_provider: string | null; dns_listening: boolean; dns_intercepted: boolean; dhcp_listening: boolean; dhcp_scope: string | null }
export interface NetworkView {
  source: Source; collected_at: string | null; zones: NetZone[]; wans: NetWan[]; unassigned: NetWan[]; internal: NetInternal[];
  link_watch: { present: boolean; interfaces?: string[]; tables?: string[]; summary?: string[]; unit_state?: string | null; scheduled?: boolean; cron_refs?: string[]; status?: string };
  dns_interception: { interfaces: string[]; proto: string | null; rule: string; to: string }[];
  dhcp: { listening: string[]; unit: string | null; note: string };
}

/* ------------------------------------------------------------------ drift / incidentes / logs */
export interface DriftDiff { added_objects: string[]; removed_objects: string[]; added_rules: { object: string; rule: string }[]; removed_rules: { object: string; rule: string }[]; reordered_objects: string[] }
export interface DriftGroup {
  id: string; kind: 'change' | 'baseline'; scope: 'ruleset' | 'routing'; classification: 'EXPECTED_CHANGE' | 'UNEXPECTED_CHANGE' | 'UNKNOWN_ORIGIN';
  managers: string[]; tables: string[]; reason: string; diff: DriftDiff | null; before_hash: string; after_hash: string;
  first_seen: string; last_seen: string; occurrences: number; status: 'OPEN' | 'RESOLVED' | 'ACCEPTED'; resolved_at?: string; accepted_at?: string; accepted_by?: string; accepted_reason?: string;
}
export interface DriftView { state: string; current_sha256?: string; baseline_sha256?: string; baseline_has_text?: boolean; groups: DriftGroup[]; current?: Record<'ruleset' | 'routing', string | null>; baseline?: Record<'ruleset' | 'routing', string | null>; legacy_hash_only_events: { count: number; first: string | null; last: string | null; note: string } }
export interface CollectorErrorGroup { op: string; error: string; count: number; first: string; last: string; status: 'ACTIVE' | 'RESOLVED' | 'UNKNOWN'; explanation: string }
export interface HostLogEntry { ts_us: number; cursor: string; unit: string; ident: string; priority: number; severity: string; boot: string; pid: string | null; message: string }
export interface HostLogPage { items: HostLogEntry[]; scanned: number; truncated: boolean; next_before_us: number | null; limits: { max_limit: number; max_scan: number; timeout_s: number; ring_bytes: number } }

/* ------------------------------------------------------------------ VPN infra-ad (login AD) */
export interface VpnAdConnected { user: string; display_name: string | null; common_name: string; real_address: string; virtual_address: string; bytes_received: number; bytes_sent: number; connected_since: string; cipher: string | null }
export interface VpnAdMember { user: string; display_name: string | null; disabled: boolean; locked: boolean; must_change_password: boolean }
export interface VpnAdView {
  instance: 'infra-ad'; unit_state: string | null; collected_at: string | null; server: VpnServerMeta | null; connected: VpnAdConnected[] | null;
  members: { state: string; items: VpnAdMember[]; ad_code?: string | null; ad_reason?: string | null; ms?: number; credential_present?: boolean; credential_set_at?: string | null };
  duplicate_login_policy: string | null; profile_available: boolean; totp: string; disconnect_enabled: boolean; how_to: { grant: string; revoke: string; rollback: string };
}
export interface VpnAdEvent { ts_us: number; type: 'CONNECT' | 'DISCONNECT' | 'AUTH_OK' | 'AUTH_FAIL'; user: string | null; real_ip: string | null; vpn_ip?: string | null; reason?: string; reason_text?: string; ad_code?: string | null; rx?: number | null; tx?: number | null; duration_s?: number | null }
export interface VpnAdSession { user: string; real_ip: string | null; vpn_ip: string | null; start_us: number | null; end_us: number | null; rx: number | null; tx: number | null; duration_s: number | null; open?: boolean }

/* ------------------------------------------------------------------ proteção / QoS */
export interface ProtectionView {
  collected_at: string | null; conntrack: { count: number; max: number; pct: number } | null; conntrack_counters: Record<string, number | null>; counters_note: string;
  interfaces: { interface: string; rx_errors: number | null; tx_errors: number | null; rx_dropped: number | null; tx_dropped: number | null; rx_crc: number | null; rx_missed: number | null }[];
  drop_rules: { id: string; table: string; chain: string; order: number; action: string; src: string[]; iif: string[]; dport: string[]; ct_state: string[]; packets: number | null; bytes: number | null; comment: string | null }[];
  fail2ban_bans: { jail: string; ip: string }[]; fail2ban_note: string | null; threat_classification: 'NOT_ENABLED' | string; threat_note: string;
}
export interface QosView { collected_at: string | null; interfaces: { interface: string; shaping: boolean; default_only: boolean; qdiscs: { kind: string; handle: string; parent?: string; root?: boolean; options: Record<string, unknown>; bytes: number | null; packets: number | null; drops: number | null; overlimits: number | null; requeues: number | null; backlog: number | null; qlen: number | null }[]; classes?: Record<string, unknown>[] | null; filters?: Record<string, unknown>[] | null; errors?: string[] }[]; classes: string; filters: string; class_count?: number; filter_count?: number; perif_collected_at?: string | null; note: string }
export interface LdapConfig { server: string; base: string; group_dn: string; bind_user: string }
export interface LdapConfigView { ok: boolean; config: LdapConfig; ca_fingerprint_sha256: string | null; credential_present: boolean; credential_set_at: string | null; login_script_values: Omit<LdapConfig, 'bind_user'>; panel_only_fields_diverge: string[]; scope_note: string }
export interface LdapTest { state: string; ms?: number; members?: number; ad_code?: string | null; ad_reason?: string | null; dc_certificate?: { subject?: string; not_after?: string; days_left?: number; error?: string }; credential_present: boolean; config: LdapConfig }

export interface NfWriter { exe: string | null; comm: string | null; parent_exe?: string | null; launched_by: 'service' | 'login-session' | 'UNKNOWN' | null; login_user: string | null; uid: string | null; changes: number; ops: Record<string, number>; first_ts: number; last_ts: number }
export interface NfWritersView {
  source: 'OBSERVED' | 'NOT_OBSERVED'; collected_at: string | null; audit_log_readable?: boolean; events?: number; isolated_netns_events?: number; isolated_netns_last_ts?: number | null; window_start_ts?: number | null; window_end_ts?: number | null;
  tables: { table: string; observed_change: boolean; writers: NfWriter[]; inferred?: { owner: string; manager: string; family: string; basis: string } | null }[];
  netlink_holders: { pid: string; comm?: string; unit?: string | null; alive: boolean; sockets: number }[]; note: string;
}

/* ---- NAT operacional (/observed/nat/view) ---- */
export type NatEvidence = 'RULE' | 'CONNTRACK' | 'INTERFACE' | 'DYNAMIC' | 'UNKNOWN';
export interface NatTo { addr: string | null; port: string | null; source: NatEvidence }
interface NatBase {
  id: string; family: string; table: string; chain: string; hook: string | null; order: number; handle: number | null; kind: string;
  opaque: boolean; owner: string; manager: string; proto: string | null; packets: number | null; bytes: number | null; counter_present: boolean;
  comment: string | null; other: string[]; unsupported: string[]; usage: string; last_hit: number | null; observed_s: number | null;
}
export interface NatInbound extends NatBase {
  entry: { iif: string[]; dst: string[]; dport: string[]; src: string[] }; to: NatTo;
  observed_flows: number | null; translated_flows: number | null; observed_targets: { to: string; flows: number }[]; hairpin_by: string[];
}
export interface NatOutbound extends NatBase {
  src: string[]; dst: string[]; dport: string[]; oif: string[]; to: NatTo; observed_flows: number | null; observed_translated: string[];
  hairpin: boolean; hairpin_for: string[];
}
export interface NatStructural extends NatBase { action: string; target: string | null }
export interface NatViewData {
  source: 'OBSERVED'; collected_at: string | null; conntrack_at: string | null; note: string;
  summary: { total: number; inbound: number; outbound: number; structural: number; dnat: number; redirect: number; snat: number; masquerade: number; opaque: number; unknown_target: number; hairpin: number };
  inbound: NatInbound[]; outbound: NatOutbound[]; structural: NatStructural[];
  sessions: { sampled: number; snat: number; dnat: number; both: number; none: number } | null;
}

/* ---- Regras do painel aplicadas em produção (/managed/*) ---- */
export type ManagedKind = 'ALLOW_IN' | 'BLOCK_IN' | 'ALLOW_FWD' | 'BLOCK_FWD' | 'PORT_FWD';
export interface ManagedRule {
  id: string; kind: ManagedKind; enabled: boolean; proto: 'tcp' | 'udp' | 'tcp+udp' | 'any';
  iif: string | null; oif: string | null; src: string[]; dst: string[]; dport: string[];
  to_addr: string | null; to_port: string | null; description: string;
}
export interface ManagedChange { op: 'ADD' | 'REMOVE' | 'CHANGE' | 'REORDER'; id: string | null; rule?: ManagedRule; before?: ManagedRule }
export interface ManagedPending { domain?: 'rules' | 'routes' | 'dns'; tx: string; by: string; at: number; deadline: number; remaining_s: number; rules: ManagedRule[]; reason: string; changes: ManagedChange[] }
export interface ManagedStatus {
  gate: string; confirm_s: number;
  active: { rules: ManagedRule[]; tx: string | null; by: string | null; at: number | null; confirmed_by?: string; confirmed_at?: number };
  pending: ManagedPending | null;
  hooks: Record<string, { present: boolean; after_handle: number | null } | null>;
}
export interface ManagedPlan { rules: ManagedRule[]; script: string; changes: ManagedChange[]; warnings: string[] }
export interface ManagedEvent { ts: number; op: string; tx?: string; by?: string; result?: string; changes?: number; reason?: string; error?: string; problems?: string[]; note?: string }

/* ---- Rotas e dois links (/network/links, /managed/routes/*) ---- */
export interface LinkCfg { id: string; name: string; iface: string; gw: string; src: string; table: number; role: 'primary' | 'backup'; why?: string }
export interface StaticRoute { id: string; dst: string; gw: string | null; dev: string; metric: number; description: string }
export interface RoutesDoc { links: LinkCfg[]; failover: { enabled: boolean }; static_routes: StaticRoute[] }
export interface LinkHealth extends LinkCfg {
  state: 'UP' | 'DOWN' | 'NOT_CONFIGURED'; gateway_ok: boolean; gateway_rtt_ms: number | null; rtt_ms: number | null; loss_pct: number | null;
  last_ok: number | null; history: { ts: number; state: string; rtt: number | null }[];
}
export interface LinksView {
  gate: string; confirm_s: number; problems: string[];
  active: { doc: RoutesDoc; tx: string | null; by: string | null; at: number | null };
  failover: { on_backup: boolean; since: number | null; by: string | null };
  kernel: { routes: unknown[]; rules: unknown[] } | null;
  health: { links: LinkHealth[]; failover: { decision?: string; enabled: boolean }; targets: string[]; interval_s: number; events: { ts: number; kind: string; ok?: boolean; error?: string }[] } | null;
  health_at: string | null; candidates: LinkCfg[];
}
export interface RoutesPlan { doc: RoutesDoc; script: string; changes: { op: string; what: string; item: Record<string, unknown> }[]; warnings: string[] }

/* ---- Exceções de DNS por origem (/dns/exceptions, /managed/dns/*) ---- */
export interface DnsException { id: string; name: string; src: string; domains: string[] }
export interface DnsDoc { exceptions: DnsException[] }
export interface DnsBaseView { net: string; view: string; view_first: boolean; blocked: string[] }
export interface DnsView {
  gate: string; confirm_s: number; file: string; file_exists: boolean; drift: string | null; error: string | null;
  active: { doc: DnsDoc; tx: string | null; by: string | null; at: number | null; confirmed_by?: string; confirmed_at?: number };
  views: DnsBaseView[];
}
export interface DnsPlan { doc: DnsDoc; script: string; changes: { op: 'ADD' | 'REMOVE' | 'CHANGE'; what: string; item: DnsException; before?: DnsException }[]; warnings: string[] }
export interface DnsRecent { src: string; queries: number; blocked: { name: string; zone: string; type: string; count: number; last: string }[]; from: string | null; to: string | null }
