// Types mirroring docs/features/API-CONTRACT.md (API v1) and backend/fwcontrol/model.py.
// Telemetry fields are nullable on purpose: a missing value is a GAP ("sem dados"), never zero.

export type Source = 'OBSERVED' | 'CANDIDATE';
export type Nullable<T> = T | null | undefined;

/* ------------------------------------------------------------------ errors */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  code?: string;
}

/* ------------------------------------------------------------------ auth */
export interface LoginRequest {
  username: string;
  password: string;
  totp_code?: string;
  recovery_code?: string;
}
export interface LoginResponse {
  user: unknown;
  csrf: string;
}
export interface Me {
  user_id: string;
  username: string;
  display_name: string;
  roles: string[];
  permissions: string[];
  must_change_password: boolean;
  mfa_enrolled: boolean;
  mfa_enroll_required: boolean;
  mode: string;
  gate: string;
}
export interface MfaEnrollResponse {
  secret: string;
  otpauth_uri: string;
}
export interface MfaConfirmResponse {
  recovery_codes: string[];
}

/* ------------------------------------------------------------------ system */
export interface SystemInfo {
  product: string;
  version: string;
  mode: string;
  gate: string;
  gates: Record<string, boolean>;
  site_id: string;
  node_id: string;
  hostname: string;
}
export type OverallHealth = 'OPERATIONAL' | 'DEGRADED' | 'CRITICAL';
export interface HealthCheck {
  name: string;
  ok: boolean;
  detail?: string;
}
export interface SubsystemHealth {
  state: string;
  checks: HealthCheck[];
}
export interface SystemHealth {
  overall: OverallHealth;
  subsystems: Record<string, SubsystemHealth>;
}
export type BreakerState = 'ON' | 'SHED';
export interface SystemResources {
  load: Nullable<number[]>;
  cpus: Nullable<number>;
  mem: Nullable<{ total: Nullable<number>; available: Nullable<number> }>;
  disk: Nullable<{
    total: Nullable<number>;
    free: Nullable<number>;
    reserve_bytes: Nullable<number>;
    within_reserve: Nullable<boolean>;
  }>;
  journal: Nullable<Record<string, unknown>>;
  breakers: Nullable<Record<string, BreakerState>>;
  /** Optional extension (not in contract v1): conntrack table usage. */
  conntrack?: Nullable<{ count: Nullable<number>; max: Nullable<number> }>;
}

/* ------------------------------------------------------------------ observed */
export interface ObservedInterface {
  name: string;
  kind: Nullable<string>;
  state: Nullable<string>;
  mtu: Nullable<number>;
  mac: Nullable<string>;
  speed_mbps: Nullable<number>;
  duplex: Nullable<string>;
  ipv4: string[];
  ipv6: string[];
  rx_bps: Nullable<number>;
  tx_bps: Nullable<number>;
  rx_pps: Nullable<number>;
  tx_pps: Nullable<number>;
  rx_errors: Nullable<number>;
  tx_errors: Nullable<number>;
  rx_dropped: Nullable<number>;
  tx_dropped: Nullable<number>;
  parent: Nullable<string>;
  vlan_id: Nullable<number>;
}
export interface ObservedInterfaces {
  source: Source;
  collected_at: Nullable<string>;
  items: ObservedInterface[];
}

export interface ObservedRoute {
  family: string | number;
  table: string | number;
  dst: string;
  gateway: Nullable<string>;
  dev: Nullable<string>;
  proto: Nullable<string>;
  metric: Nullable<number>;
  type: Nullable<string>;
}
export interface ObservedIpRule {
  family: string | number;
  priority: number;
  selector: Nullable<string>;
  action: Nullable<string>;
  table: Nullable<string | number>;
}
export interface ObservedRoutes {
  source: Source;
  items: ObservedRoute[];
  rules: ObservedIpRule[];
}

export type RuleStatus = 'MANAGED_CANDIDATE' | 'OPAQUE_UNMANAGED' | string;
export interface ObservedRule {
  handle: Nullable<number>;
  position: number;
  source_syntax: string;
  status: RuleStatus;
  confidence: Nullable<number>;
  unsupported: string[];
  verdict: Nullable<string>;
  nat: Nullable<{ kind: string; addr?: string; port?: number }>;
  comment: Nullable<string>;
  counter: Nullable<{ packets: Nullable<number>; bytes: Nullable<number> }>;
}
export interface ObservedChain {
  name: string;
  hook: Nullable<string>;
  type: Nullable<string>;
  prio: Nullable<number>;
  policy: Nullable<string>;
  rules: ObservedRule[];
}
export interface ObservedTable {
  family: string;
  name: string;
  owner: string;
  manager: string;
  chains: ObservedChain[];
}
export interface RulesetSummary {
  tables: number;
  rules: number;
  managed_candidates: number;
  opaque: number;
  owners: string[];
  ownership: string;
  conflict: Nullable<string>;
  shared_hooks: Record<string, string[]>;
}
export interface ObservedRuleset {
  source: Source;
  summary: RulesetSummary;
  tables: ObservedTable[];
}

export interface ObservedNatItem {
  table: string;
  family: string;
  chain: string;
  hook: Nullable<string>;
  prio: Nullable<number>;
  kind: string;
  match: Nullable<string>;
  translate: Nullable<string>;
  owner: string;
  status: RuleStatus;
  packets: Nullable<number>;
}
export interface ObservedNat {
  source: Source;
  items: ObservedNatItem[];
}

export interface ObservedSession {
  family: string | number;
  protocol: string;
  state?: Nullable<string>; // absent for UDP
  flow_state: Nullable<string>;
  src: string;
  dst: string;
  sport: Nullable<number>;
  dport: Nullable<number>;
  packets: Nullable<number>;
  bytes: Nullable<number>;
  timeout: Nullable<number>;
  nat: Nullable<{ type: string; to: string }>;
  reply: unknown;
}
export interface ObservedSessions {
  source: Source;
  collected_at: Nullable<string>;
  total: number;
  items: ObservedSession[];
}

export interface Ownership {
  classification: string;
  conflict: Nullable<string>;
  managers: unknown[];
  dormant: unknown[];
}
export interface Drift {
  state: 'IN_SYNC' | 'DRIFT_DETECTED' | 'UNKNOWN';
  current_sha256: Nullable<string>;
  baseline_sha256: Nullable<string>;
  collected_at: Nullable<string>;
}

export interface VpnClient {
  common_name: string;
  real_address: Nullable<string>;
  virtual_address: Nullable<string>;
  bytes_received: Nullable<number>;
  bytes_sent: Nullable<number>;
  connected_since: Nullable<string>;
  cipher: Nullable<string>;
}
export interface VpnCertificate {
  common_name: string;
  status: string;
  expires: Nullable<string>;
  revoked_at: Nullable<string>;
  serial: Nullable<string>;
}
export interface ObservedVpn {
  source: Source;
  openvpn: Nullable<{ clients: VpnClient[]; certificates: VpnCertificate[] }>;
}

/* ------------------------------------------------------------------ explain (production observed) */
export interface ExplainRequest {
  src: string;
  dst: string;
  proto: string;
  dport?: number;
  in_iface: string;
  icmp_type?: string;
  ct_state?: string;
}
export interface ExplainRuleStep {
  table: string;
  chain: string;
  handle: Nullable<number>;
  rule: string;
  owner: string;
  result: string;
  detail: Nullable<string>;
}
export interface ExplainChain {
  base_chain: string;
  priority: number;
  owner: string;
  verdict: string;
  steps: ExplainRuleStep[];
}
export interface ExplainStage {
  stage: string;
  verdict?: Nullable<string>;
  decision?: Nullable<string>;
  route?: Nullable<Record<string, unknown>>;
  trace?: Nullable<string[]>;
  chains?: Nullable<ExplainChain[]>;
  nat?: Nullable<{ kind: string; addr?: string; port?: number }>;
  uncertain?: boolean;
}
export interface ExplainResponse {
  final: Nullable<string>;
  uncertain: boolean;
  egress: Nullable<string>;
  dnat: Nullable<string>;
  snat: Nullable<string>;
  stages: ExplainStage[];
}

/* ------------------------------------------------------------------ candidate configuration (model.py) */
export type ZoneAntiSpoof = 'OFF' | 'LOOSE' | 'STRICT' | 'POLICY_BASED';
export interface Zone {
  id: string;
  name: string;
  description: string;
  interfaces: string[];
  antispoof: ZoneAntiSpoof;
}
export type AddrKind = 'HOST' | 'NETWORK' | 'RANGE' | 'FQDN' | 'ASN' | 'GEO';
export interface AddressObject {
  id: string;
  name: string;
  kind: AddrKind;
  value: string;
  description: string;
}
export interface AddressGroup {
  id: string;
  name: string;
  members: string[];
  description: string;
}
export type Proto = 'TCP' | 'UDP' | 'ICMP' | 'ICMPV6' | 'PROTO';
export interface PortRange {
  start: number;
  end: number;
}
export interface ServiceObject {
  id: string;
  name: string;
  protocol: Proto;
  ports: PortRange[];
  src_ports: PortRange[];
  icmp_types: string[];
  proto_number: Nullable<number>;
  description: string;
}
export interface ServiceGroup {
  id: string;
  name: string;
  members: string[];
  description: string;
}
export type PolicyAction = 'ACCEPT' | 'DROP' | 'REJECT' | 'LOG' | 'RATE_LIMIT';
export interface RateLimit {
  rate: number;
  per: 'second' | 'minute' | 'hour';
  burst: number;
}
export interface Schedule {
  days: number[];
  start: string;
  end: string;
}
export interface FirewallPolicy {
  id: string;
  name: string;
  enabled: boolean;
  src_zones: string[];
  dst_zones: string[];
  src_addrs: string[];
  dst_addrs: string[];
  services: string[];
  schedule: Nullable<Schedule>;
  action: PolicyAction;
  rate_limit: Nullable<RateLimit>;
  log: boolean;
  nat_behavior: string;
  qos_class: Nullable<'PROTECTED' | 'NORMAL' | 'CONSTRAINED'>;
  security_profile: Nullable<string>;
  description: string;
  tags: string[];
  owner?: string;
  created_by?: string;
  modified_by?: string;
  created_at?: string;
  updated_at?: string;
}
export type NatKind = 'SNAT' | 'MASQUERADE' | 'DNAT' | 'PORT_FORWARD' | 'ONE_TO_ONE' | 'REDIRECT';
export interface NatRule {
  id: string;
  name: string;
  enabled: boolean;
  kind: NatKind;
  family: 4 | 6;
  in_zones: string[];
  out_zones: string[];
  src_addrs: string[];
  dst_addrs: string[];
  service: Nullable<string>;
  translate_addr: Nullable<string>;
  translate_port: Nullable<number>;
  hairpin_zones: string[];
  description: string;
  tags: string[];
}
export interface Route {
  /** Not in model.py: routes have no id; the UI falls back to the list index. */
  id?: string;
  dst: string;
  dev: Nullable<string>;
  gateway: Nullable<string>;
  table: string;
  metric: number;
}
export interface ManagementAccess {
  zone: string;
  service: string;
  src_addrs: string[];
}
export interface Settings {
  input_default: 'DROP' | 'REJECT' | 'ACCEPT';
  forward_default: 'DROP' | 'REJECT' | 'ACCEPT';
  output_default: 'DROP' | 'ACCEPT';
  drop_invalid: boolean;
  icmpv6_essentials: boolean;
  icmpv4_essentials: boolean;
  log_rate_per_second: number;
  log_default_drop: boolean;
  management: ManagementAccess[];
  interface_addresses: Record<string, string[]>;
}
export interface ConfigDocument {
  schema_version: number;
  site_id: string;
  node_id: string;
  zones: Zone[];
  address_objects: AddressObject[];
  address_groups: AddressGroup[];
  services: ServiceObject[];
  service_groups: ServiceGroup[];
  policies: FirewallPolicy[];
  nat: NatRule[];
  routes: Route[];
  settings: Settings;
}
export type CollectionName =
  | 'zones'
  | 'address_objects'
  | 'address_groups'
  | 'services'
  | 'service_groups'
  | 'policies'
  | 'nat'
  | 'routes'
  | 'wan_links'
  | 'link_groups'
  | 'vlans'
  | 'lan_networks'
  | 'bonds'
  | 'probe_sets'
  | 'quality_profiles'
  | 'sdwan_policies';

export interface ConfigSummary {
  id: string;
  name: string;
  comment?: Nullable<string>;
  state?: Nullable<string>;
  created_at?: Nullable<string>;
  created_by?: Nullable<string>;
  updated_at?: Nullable<string>;
}
export interface ConfigDetail extends ConfigSummary {
  document: ConfigDocument;
}
export interface CreateConfigRequest {
  name: string;
  comment: string;
  from: string; // "empty" | "sample" | "<id>"
}

export type Severity = 'ERROR' | 'WARNING' | 'INFO';
export interface Finding {
  severity: Severity;
  code: string;
  message: string;
  object_id: Nullable<string>;
  related: Nullable<string[]>;
}
export interface ValidationResult {
  ok: boolean;
  syntax: string;
  syntax_output: Nullable<string>;
  counts: Nullable<Record<string, number>>;
  findings: Finding[];
}
export interface SimulateRequest {
  src: string;
  dst: string;
  proto: string;
  dport: number;
  sport?: number;
  icmp_type?: string;
  in_iface?: string;
  in_zone?: string;
  ct_state?: string;
}
export interface SimulateResponse {
  final_action: string;
  reason: string;
  ingress_zone: Nullable<string>;
  egress_zone: Nullable<string>;
  egress_iface: Nullable<string>;
  route: Nullable<string>;
  chain: Nullable<string>;
  matched_policy_id: Nullable<string>;
  matched_policy_name: Nullable<string>;
  rule_tag: Nullable<string>;
  dnat: Nullable<string>;
  snat: Nullable<string>;
  qos_class: Nullable<string>;
  security_profile: Nullable<string>;
  logged: boolean;
  steps: { stage: string; result: string; detail: string }[];
}
export interface RenderResponse {
  text: string;
  warnings: string[];
  rule_count: number;
}
export interface DiffResponse {
  diff: string;
}
export type ApplyTarget = 'lab:fwc-lab-fw' | 'production';

/* ------------------------------------------------------------------ users & audit */
export interface RolesResponse {
  roles: Record<string, string[]>;
  order: string[];
}
export interface User {
  id: string;
  username: string;
  display_name: string;
  roles: string[];
  disabled?: boolean;
  mfa_enrolled?: boolean;
  must_change_password?: boolean;
  expires_at?: Nullable<string>;
  last_login_at?: Nullable<string>;
  created_at?: Nullable<string>;
}
export interface CreateUserRequest {
  username: string;
  display_name: string;
  password: string;
  roles: string[];
  expires_at?: string;
}
export interface PatchUserRequest {
  display_name?: string;
  roles?: string[];
  disabled?: boolean;
  expires_at?: string | null;
}
export interface AuditEntry {
  id: string | number;
  ts: string;
  actor: Nullable<string>;
  source_ip: Nullable<string>;
  action: string;
  target: Nullable<string>;
  result: Nullable<string>;
  reason: Nullable<string>;
  before: unknown;
  after: unknown;
}
export interface AuditPage {
  total: number;
  items: AuditEntry[];
}
/** /audit/verify is not detailed in the contract; fields are read defensively. */
export interface AuditVerify {
  ok?: boolean;
  valid?: boolean;
  checked?: number;
  count?: number;
  first_bad_id?: Nullable<string | number>;
  broken_at?: Nullable<string | number>;
  detail?: Nullable<string>;
  [k: string]: unknown;
}

/* ------------------------------------------------------------------ intel / topology / compliance / misc */
export interface TopItem {
  key: string;
  sessions: Nullable<number>;
  bytes: Nullable<number>;
}
export interface IntelTop {
  source: Source;
  items: TopItem[];
}
export interface GeoItem {
  country: string;
  sessions: Nullable<number>;
  bytes: Nullable<number>;
  /** Optional per-mode counters (not in contract v1). Absent = "sem dados", never 0. */
  allow?: Nullable<number>;
  block?: Nullable<number>;
  threat?: Nullable<number>;
}
export interface IntelGeo {
  approximate: boolean;
  dataset: Nullable<string>;
  items: GeoItem[];
}
export interface AsnItem {
  asn: number | string;
  org: Nullable<string>;
  country: Nullable<string>;
  sessions: Nullable<number>;
  bytes: Nullable<number>;
}
export interface IntelAsn {
  dataset: Nullable<string>;
  items: AsnItem[];
}
export interface TopologyNode {
  id: string;
  type: string;
  label: string;
  data: Nullable<Record<string, unknown>>;
}
export interface TopologyEdge {
  id: string;
  source: string;
  target: string;
  data: Nullable<{
    bps: Nullable<number>;
    pps: Nullable<number>;
    sessions: Nullable<number>;
    drops: Nullable<number>;
    health: Nullable<string>;
  }>;
}
export interface Topology {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
}
export type ComplianceState =
  | 'PASS_OBSERVED'
  | 'POTENTIAL_DEVIATION'
  | 'UNKNOWN'
  | 'NOT_APPLICABLE'
  | 'NOT_OBSERVED';
export interface ComplianceObservation {
  id: string;
  family: string;
  standard: string;
  section: Nullable<string>;
  requirement: string;
  state: ComplianceState | string;
  observed: Nullable<string>;
  evidence: unknown;
  impact: Nullable<string>;
  classification: Nullable<string>;
  production_change: string;
}
export interface ComplianceMatrix {
  verified_at: Nullable<string>;
  items: Record<string, unknown>[];
}
export interface TimelineItem {
  ts: string;
  kind: string;
  source: Nullable<string>;
  summary: string;
  data: unknown;
}
export interface Timeline {
  items: TimelineItem[];
}
export interface JournalGap {
  start?: Nullable<string>;
  end?: Nullable<string>;
  from?: Nullable<string>;
  to?: Nullable<string>;
  kind?: Nullable<string>;
  reason?: Nullable<string>;
  records_lost?: Nullable<number>;
  [k: string]: unknown;
}
/** /observability/journal is not detailed in the contract; rendered defensively. */
export interface JournalStatus {
  state?: Nullable<string>;
  pressure?: Nullable<string>;
  gaps?: Nullable<JournalGap[]>;
  consumers?: Nullable<Record<string, unknown>[]>;
  [k: string]: unknown;
}
export interface LabStatus {
  available: boolean;
  reason: Nullable<string>;
  hard_stops: Nullable<(string | Record<string, unknown>)[]>;
}
export interface VpnDryRunRequest {
  action: 'create' | 'revoke';
  name: string;
}
export interface VpnDryRunResponse {
  executed: false;
  steps: { order: number; description: string; command: Nullable<string>; files: Nullable<string[]>; effect: Nullable<string> }[];
}

/* ------------------------------------------------------------------ network section (candidate model)
 * Item shapes below are the frontend's proposal (contract only names the collections).
 * Unknown extra fields are preserved on edit (the UI merges its form into the original item). */
export interface NetworkOwnership {
  network_manager: Nullable<string>;
  routing_owners: string[];
  classification: Nullable<string>;
  conflict: Nullable<string>;
}
export type WanAddressing = 'DHCP' | 'STATIC' | 'PPPOE' | 'IPV6' | 'DUAL_STACK';
export type MssMode = 'AUTO' | 'DISABLED' | 'CUSTOM';
export interface WanLink {
  id: string;
  name: string;
  enabled?: boolean;
  interface: string;
  addressing: WanAddressing;
  ipv4_cidr?: Nullable<string>;
  gateway4?: Nullable<string>;
  ipv6_cidr?: Nullable<string>;
  gateway6?: Nullable<string>;
  routed_blocks?: string[];
  pppoe_username?: Nullable<string>;
  provider?: Nullable<string>;
  bandwidth_down_mbps?: Nullable<number>;
  bandwidth_up_mbps?: Nullable<number>;
  cost?: Nullable<number>;
  mtu?: Nullable<number>;
  mss_mode?: MssMode;
  mss_value?: Nullable<number>;
  quality_profile?: Nullable<string>;
  probe_set?: Nullable<string>;
  link_group?: Nullable<string>;
  role?: 'PRIMARY' | 'BACKUP' | 'ACTIVE';
  description?: string;
}
export interface LinkGroup {
  id: string;
  name: string;
  mode: 'FAILOVER' | 'LOAD_BALANCE';
  members: string[];
  description?: string;
}
export interface DhcpScope {
  enabled: boolean;
  range_start?: Nullable<string>;
  range_end?: Nullable<string>;
  lease_seconds?: Nullable<number>;
  dns?: string[];
}
export interface Vlan {
  id: string;
  name: string;
  parent: string;
  vlan_id: number;
  cidr?: Nullable<string>;
  mtu?: Nullable<number>;
  zone?: Nullable<string>;
  dhcp?: Nullable<DhcpScope>;
  description?: string;
}
export interface LanNetwork {
  id: string;
  name: string;
  interface: string;
  cidr: string;
  gateway?: Nullable<string>;
  zone?: Nullable<string>;
  dhcp?: Nullable<DhcpScope>;
  description?: string;
}
export interface Bond {
  id: string;
  name: string;
  mode: string;
  members: string[];
  mtu?: Nullable<number>;
  lacp_rate?: Nullable<string>;
  miimon?: Nullable<number>;
  description?: string;
}
export interface ProbeSet {
  id: string;
  name: string;
  probe_type: string;
  targets: string[];
  interval_s?: Nullable<number>;
  enabled?: boolean;
  description?: string;
}
export interface QualityProfile {
  id: string;
  name: string;
  max_latency_ms?: Nullable<number>;
  max_jitter_ms?: Nullable<number>;
  max_loss_pct?: Nullable<number>;
  min_availability_pct?: Nullable<number>;
  description?: string;
}
export interface SdwanPolicy {
  id: string;
  name: string;
  enabled?: boolean;
  src_addrs: string[];
  profile: string;
  preferred_links: string[];
  criterion: string;
  fallback: string[];
  description?: string;
}
export interface SdwanRankingItem {
  link_id: string;
  name: string;
  provider: Nullable<string>;
  state: Nullable<string>;
  score: Nullable<number>;
  latency_ms: Nullable<number>;
  jitter_ms: Nullable<number>;
  loss_pct: Nullable<number>;
  availability_pct: Nullable<number>;
  capacity_down_mbps: Nullable<number>;
  cost: Nullable<number>;
  rank: Nullable<number>;
  components: Nullable<Record<string, unknown>>;
  /** Optional (not in contract): utilization and sessions per link. */
  utilization_pct?: Nullable<number>;
  sessions?: Nullable<number>;
}
export interface SdwanRanking {
  profile: string;
  measured: boolean;
  items: SdwanRankingItem[];
}
export interface SdwanExplainRequest {
  src: string;
  dst: string;
  proto: string;
  dport?: number;
  profile?: string;
}
export interface SdwanExplainResponse {
  selected_link: Nullable<string>;
  routing_table: Nullable<string>;
  nexthop: Nullable<string>;
  nat: Nullable<string>;
  policy: Nullable<string>;
  reason: Nullable<string>;
  candidates: {
    name: string;
    score: Nullable<number>;
    latency_ms: Nullable<number>;
    jitter_ms: Nullable<number>;
    loss_pct: Nullable<number>;
    eligible: boolean;
    why: Nullable<string>;
  }[];
}
export interface ProbeCatalogItem {
  provider: string;
  service: string;
  source: Nullable<string>;
  last_updated: Nullable<string>;
  fqdns: string[];
  ports: (number | string)[];
  protocol: Nullable<string>;
  probe_type: Nullable<string>;
  verification_status: Nullable<string>;
}
