/*
 * VPN (OpenVPN real do host). Tabs: Overview · Clientes · Sessões · Certificados · CA · Revogação · Servidor · Logs.
 * Gate VPN_CLIENT_LIFECYCLE fechado: criar/revogar executam DRY-RUN do procedimento real (mooo-vpn). Mesma UX do fluxo futuro.
 * Nunca exibe chave privada nem segredo: só metadados públicos e "presente".
 */
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertTriangle, BadgeCheck, Ban, ChevronRight, Clock, FileKey2, KeyRound, Network, Play, Search, Server, ShieldCheck, Users, Wifi, X, type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useObservedVpn, useVpnDryRun } from '../../api/observed';
import { VpnAdPanel } from './VpnAd';
import type { VpnCertView, VpnClientView, VpnFullView, VpnSession } from '../../api/types';
import { ErrorState } from '../../design-system';
import { ago, bytes, when } from '../../lib/format';
import { cn, semOf, SemBadge, Shimmer, StatusDot, Tip, type Sem } from '../../ui/primitives';

const TABS = [
  { id: 'overview', label: 'Overview' }, { id: 'ad', label: 'Login com Active Directory' }, { id: 'clients', label: 'Clientes' }, { id: 'sessions', label: 'Sessões' },
  { id: 'certificates', label: 'Certificados' }, { id: 'ca', label: 'CA' }, { id: 'revocation', label: 'Revogação' },
  { id: 'server', label: 'Servidor' }, { id: 'logs', label: 'Logs' },
] as const;
type TabId = (typeof TABS)[number]['id'];
const ease = [0.22, 1, 0.36, 1] as const;
const STATUS_SEM: Record<string, Sem> = { ACTIVE: 'allow', OFFLINE: 'unknown', REVOKED: 'drop', EXPIRED: 'drop', EXPIRING: 'alert', VALID: 'allow' };
const GATE_TIP = 'VPN_CLIENT_LIFECYCLE não autorizado: a ação roda como SIMULAÇÃO do procedimento real (nada é executado).';

export default function VpnPage() {
  const params = useParams();
  const nav = useNavigate();
  const tab: TabId = (TABS.find((t) => t.id === params.tab)?.id ?? 'overview') as TabId;
  const q = useObservedVpn();
  const v = q.data?.view;
  const [wizard, setWizard] = useState(false);
  const [revoke, setRevoke] = useState<VpnClientView | null>(null);
  const [client, setClient] = useState<VpnClientView | null>(null);
  return (
    <div className="mx-auto flex max-w-[1800px] flex-col gap-3 px-4 pb-24 pt-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><KeyRound className="size-[18px]" /></span>
        <div className="min-w-0">
          <h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">VPN</h1>
          <p className="m-0 text-[12.5px] text-fg-secondary">OpenVPN real do host: clientes, sessões, certificados, CA e revogação. Criação/revogação em modo simulação.</p>
        </div>
        <span className="flex-1" />
        <Tip content={GATE_TIP}><span><SemBadge sem="inspect">vpn client management · observe only</SemBadge></span></Tip>
        <button type="button" onClick={() => setWizard(true)} className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[12.5px] font-medium text-[var(--fg-on-accent)] hover:bg-[var(--accent-hover)]">
          <Play className="size-3.5" /> Simular novo cliente
        </button>
      </header>
      <nav className="sticky top-[var(--topbar-h)] z-[5] -mx-4 flex items-center gap-0.5 overflow-x-auto border-b border-subtle bg-[color-mix(in_oklab,var(--canvas)_92%,transparent)] px-4 backdrop-blur" role="tablist" aria-label="VPN">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => nav(`/vpn/${t.id}`)}
            className={cn('relative h-10 shrink-0 px-3 text-[12.5px] font-medium', tab === t.id ? 'text-fg-strong' : 'text-fg-secondary hover:text-fg')}>
            {t.label}
            {t.id === 'sessions' && v?.sessions ? <span className="ml-1 rounded bg-surface-3 px-1 font-mono text-[10px]">{v.sessions.length}</span> : null}
            {tab === t.id && <motion.span layoutId="vpn-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-accent" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
          </button>
        ))}
      </nav>
      {q.isLoading && <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Shimmer key={i} className="h-8" />)}</div>}
      {q.error && <ErrorState error={q.error} what="ler a VPN observada" onRetry={() => void q.refetch()} />}
      {q.data && !v && <Empty icon={Server} title="Visão da VPN indisponível" why="O backend instalado ainda não fornece a visão consolidada." next="Atualize o pacote." />}
      {v && tab === 'overview' && <Overview v={v} onTab={(t) => nav(`/vpn/${t}`)} />}
      {tab === 'ad' && <VpnAdPanel />}
      {v && tab === 'clients' && <Clients v={v} onRevoke={setRevoke} onOpen={setClient} />}
      {v && tab === 'sessions' && <Sessions v={v} />}
      {v && tab === 'certificates' && <Certificates v={v} onOpen={(c) => setClient(v.clients.find((x) => x.serial === c.serial) ?? null)} />}
      {v && tab === 'ca' && <CaView v={v} />}
      {v && tab === 'revocation' && <Revocation v={v} />}
      {v && tab === 'server' && <ServerView v={v} />}
      {tab === 'logs' && <Empty icon={Clock} title="Logs do OpenVPN: NOT AVAILABLE ainda" why="O visualizador read-only do journald do host (bloco B) ainda não foi implementado; nada é inventado aqui." next="Quando existir, esta aba abrirá filtrada em openvpn-server@infra e no cliente selecionado." />}
      <ClientWizard open={wizard} onClose={() => setWizard(false)} v={v} procedure={q.data?.procedure ?? ''} />
      <RevokeDialog client={revoke} onClose={() => setRevoke(null)} />
      <ClientDrawer client={client} onClose={() => setClient(null)} onRevoke={(c) => { setClient(null); setRevoke(c); }} />
    </div>
  );
}

/* ------------------------------------------------------------------ Overview */
function Overview({ v, onTab }: { v: VpnFullView; onTab: (t: TabId) => void }) {
  const s = v.server;
  const tiles: { label: string; value: ReactNode; sem?: Sem; icon: LucideIcon; tab?: TabId; hint?: string }[] = [
    { label: 'Servidor', value: (v.unit_state ?? 'UNKNOWN').toUpperCase(), sem: semOf(v.unit_state === 'active' ? 'UP' : v.unit_state), icon: Server, tab: 'server', hint: 'openvpn-server@infra.service (systemctl is-active)' },
    { label: 'Transporte', value: s ? `${(s.proto ?? '?').toUpperCase()}/${s.port ?? '?'}` : 'N/A', icon: Wifi, tab: 'server' },
    { label: 'Túnel / rede', value: s ? `${s.dev ?? '?'} · ${s.network ?? '?'}` : 'N/A', icon: Network, tab: 'server' },
    { label: 'Clientes conectados', value: v.sessions ? v.sessions.length : 'N/A', sem: 'inspect', icon: Users, tab: 'sessions' },
    { label: 'Certificados expirando', value: v.pki.expiring, sem: v.pki.expiring ? 'alert' : 'allow', icon: Clock, tab: 'certificates', hint: `≤ ${v.expiring_threshold_days} dias` },
    { label: 'CRL', value: v.crl ? (v.pki.crl_days_left != null && v.pki.crl_days_left < 0 ? 'EXPIRADA' : 'VÁLIDA') : 'N/A', sem: v.crl ? (v.pki.crl_days_left != null && v.pki.crl_days_left < 0 ? 'drop' : 'allow') : 'unknown', icon: Ban, tab: 'revocation', hint: v.crl?.next_update ? `próxima atualização ${when(v.crl.next_update)}` : undefined },
  ];
  const warnings: { sem: Sem; text: string }[] = [];
  if (v.pki.revoked_missing_from_crl.length) warnings.push({ sem: 'drop', text: `${v.pki.revoked_missing_from_crl.length} certificado(s) revogado(s) no index mas ausentes da CRL publicada.` });
  if (v.pki.expiring) warnings.push({ sem: 'alert', text: `${v.pki.expiring} certificado(s) expiram em até ${v.expiring_threshold_days} dias.` });
  if (v.pki.ca_days_left != null && v.pki.ca_days_left < 180) warnings.push({ sem: 'alert', text: `A CA expira em ${v.pki.ca_days_left} dias.` });
  if (s && !s.crl_verify) warnings.push({ sem: 'drop', text: 'crl-verify não está configurado: certificados revogados ainda conectariam.' });
  return (
    <div className="space-y-3">
      <motion.div initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.04 } } }} className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] bg-[var(--border-subtle)] shadow-[inset_0_0_0_1px_var(--border-subtle)] md:grid-cols-3 2xl:grid-cols-6">
        {tiles.map((t) => (
          <motion.button key={t.label} type="button" variants={{ h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0, transition: { duration: 0.28, ease } } }}
            onClick={() => t.tab && onTab(t.tab)} title={t.hint} className="bg-surface-1 p-3 text-left transition-colors hover:bg-surface-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.07em] text-fg-tertiary"><t.icon className="size-3.5" />{t.label}</div>
            <div className={cn('mt-1.5 font-mono text-[18px] font-semibold text-fg-strong')} style={t.sem ? { color: `var(--${t.sem})` } : undefined}>{t.value}</div>
          </motion.button>
        ))}
      </motion.div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Saúde da PKI" icon={ShieldCheck}>
          <ul className="space-y-1.5 text-[12.5px]">
            <Row k="CA" v={v.ca?.subject ?? 'N/A'} extra={v.pki.ca_days_left != null ? `expira em ${v.pki.ca_days_left} dias` : undefined} />
            <Row k="Certificados válidos" v={String(v.pki.valid)} />
            <Row k="Expirando / expirados" v={`${v.pki.expiring} / ${v.pki.expired}`} />
            <Row k="Revogados" v={String(v.pki.revoked)} extra={v.pki.revoked_missing_from_crl.length ? 'fora da CRL!' : 'todos na CRL'} />
          </ul>
          {warnings.length === 0 ? (
            <p className="m-0 mt-2 flex items-center gap-1.5 text-[12px] text-allow"><BadgeCheck className="size-4" /> Nenhum alerta de PKI nos dados observados.</p>
          ) : (
            <ul className="mt-2 space-y-1">{warnings.map((w) => <li key={w.text} className="flex items-start gap-1.5 text-[12px]" style={{ color: `var(--${w.sem})` }}><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{w.text}</li>)}</ul>
          )}
        </Panel>
        <Panel title="Topologia" icon={Network}>
          <VpnTopology v={v} />
        </Panel>
      </div>
    </div>
  );
}

function VpnTopology({ v }: { v: VpnFullView }) {
  const nodes = ['Internet', `OpenVPN ${v.server?.proto?.toUpperCase() ?? ''}/${v.server?.port ?? '?'}`, `${v.server?.dev ?? 'tun?'} · ${v.server?.network ?? '?'}`, ...(v.server?.pushed_routes.length ? v.server.pushed_routes.map((r) => `rede ${r}`) : ['sem rotas empurradas'])];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {nodes.map((n, i) => (
        <motion.div key={n} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08, duration: 0.25 }} className="flex items-center gap-2">
          <span className="rounded-md bg-surface-2 px-2 py-1 font-mono text-[11.5px] text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]">{n}</span>
          {i < nodes.length - 1 && (
            <span className="relative h-px w-8 overflow-hidden bg-[var(--border-strong)]">
              {v.sessions && v.sessions.length > 0 && <motion.span className="absolute inset-y-0 w-3 bg-inspect" animate={{ x: [-12, 32] }} transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }} />}
            </span>
          )}
        </motion.div>
      ))}
      <p className="m-0 mt-2 w-full text-[11.5px] text-fg-tertiary">DNS empurrado: <span className="font-mono">{v.server?.pushed_dns.join(', ') || 'nenhum'}</span> · redirect-gateway: {v.server?.redirect_gateway ? 'sim' : 'não'}. Animação só quando há sessões ativas.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ Clientes */
function Clients({ v, onRevoke, onOpen }: { v: VpnFullView; onRevoke: (c: VpnClientView) => void; onOpen: (c: VpnClientView) => void }) {
  const [q, setQ] = useState('');
  const [st, setSt] = useState<string>('ALL');
  const RANK: Record<string, number> = { ACTIVE: 0, EXPIRING: 1, OFFLINE: 2, EXPIRED: 3, REVOKED: 4 };
  const rows = useMemo(() => v.clients.filter((c) => (st === 'ALL' || c.status === st) && (!q || `${c.common_name} ${c.serial} ${c.sessions.map((s) => `${s.real_address} ${s.virtual_address}`).join(' ')}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => RANK[a.status] - RANK[b.status] || a.common_name.localeCompare(b.common_name)), [v, q, st]);
  const counts = useMemo(() => v.clients.reduce<Record<string, number>>((a, c) => ({ ...a, [c.status]: (a[c.status] ?? 0) + 1 }), {}), [v]);
  return (
    <div className="space-y-2">
      <Toolbar q={q} setQ={setQ} placeholder="Cliente, CN, IP real/virtual, serial…">
        {['ALL', 'ACTIVE', 'OFFLINE', 'EXPIRING', 'EXPIRED', 'REVOKED'].map((s) => (
          <button key={s} type="button" aria-pressed={st === s} onClick={() => setSt(s)}
            className={cn('h-7 rounded-md px-2 font-mono text-[10.5px] font-semibold', st === s ? 'bg-accent text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)]')}>
            {s}{s !== 'ALL' && counts[s] ? ` ${counts[s]}` : s === 'ALL' ? ` ${v.clients.length}` : ''}
          </button>
        ))}
      </Toolbar>
      <Table cols="minmax(170px,1.3fr) 92px 76px 70px 140px 118px 150px 92px 120px" head={['Cliente', 'Status', 'Cert.', 'Dias', 'Conectado desde', 'IP virtual', 'IP real', 'RX', 'Ações']}>
        {rows.map((c) => {
          const s = c.sessions[0];
          return (
            <div key={c.serial} role="row" tabIndex={0} onClick={() => onOpen(c)} onKeyDown={(e) => e.key === 'Enter' && onOpen(c)}
              className="grid h-[32px] cursor-pointer items-center gap-2 border-b border-subtle px-3 text-[12px] hover:bg-[var(--hover)]" style={{ gridTemplateColumns: 'minmax(170px,1.3fr) 92px 76px 70px 140px 118px 150px 92px 120px' }}>
              <span className="flex min-w-0 items-center gap-2"><StatusDot sem={STATUS_SEM[c.status]} live={c.status === 'ACTIVE'} /><span className="truncate font-mono text-fg-strong">{c.common_name}</span></span>
              <SemBadge sem={STATUS_SEM[c.status]}>{c.status}</SemBadge>
              <span className="font-mono text-[11px] text-fg-secondary">{c.certificate_status}</span>
              <span className="font-mono text-[11px] text-fg-secondary" title={c.expires ?? ''}>{c.days_left != null ? `${c.days_left} d` : 'N/A'}</span>
              <span className="font-mono text-[11px] text-fg-secondary">{s ? s.connected_since : <span className="text-fg-tertiary">N/A</span>}</span>
              <span className="truncate font-mono text-[11.5px]">{s?.virtual_address ?? '—'}</span>
              <span className="truncate font-mono text-[11.5px] text-fg-secondary">{s?.real_address ?? '—'}</span>
              <span className="font-mono text-[11px] text-fg-secondary">{s ? `↓${bytes(s.bytes_received)}` : '—'}</span>
              <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                {c.status !== 'REVOKED' && (
                  <Tip content={GATE_TIP}><button type="button" onClick={() => onRevoke(c)} className="rounded px-1.5 py-0.5 text-[11.5px] text-drop hover:bg-[var(--drop-bg)]">Revogar (simular)</button></Tip>
                )}
              </span>
            </div>
          );
        })}
      </Table>
      {rows.length === 0 && <Empty icon={Users} title="Nenhum cliente corresponde ao filtro" why="Filtros e busca só escondem linhas." next="Limpe a busca." />}
      <p className="m-0 text-[11.5px] text-fg-tertiary">"Emitido em" não aparece porque o index.txt do easy-rsa não registra a data de emissão (só validade e revogação).</p>
    </div>
  );
}

/* ------------------------------------------------------------------ Sessões */
function Sessions({ v }: { v: VpnFullView }) {
  const [q, setQ] = useState('');
  if (v.sessions === null) return <Empty icon={Wifi} title="Status do servidor não observado" why="O arquivo de status do OpenVPN não foi lido pelo coletor." next="Veja Observability na faixa de saúde." />;
  const rows = v.sessions.filter((s) => !q || `${s.common_name} ${s.real_address} ${s.virtual_address}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-2">
      <Toolbar q={q} setQ={setQ} placeholder="Cliente, IP real ou virtual…" />
      <Table cols="minmax(200px,1.4fr) 170px 150px 170px 110px 110px 110px 150px" head={['Cliente', 'IP real', 'IP virtual', 'Conectado desde', 'Duração', 'RX', 'TX', 'Cipher']}>
        {rows.map((s: VpnSession) => (
          <div key={`${s.common_name}-${s.real_address}`} className="grid h-[32px] items-center gap-2 border-b border-subtle px-3 text-[12px]" style={{ gridTemplateColumns: 'minmax(200px,1.4fr) 170px 150px 170px 110px 110px 110px 150px' }}>
            <span className="flex items-center gap-2"><StatusDot sem="allow" live /><span className="truncate font-mono text-fg-strong">{s.common_name}</span></span>
            <span className="truncate font-mono">{s.real_address}</span><span className="font-mono">{s.virtual_address}</span>
            <span className="font-mono text-[11px] text-fg-secondary">{s.connected_since}</span>
            <span className="font-mono text-[11px] text-fg-secondary">{ago(s.connected_since.replace(' ', 'T'))}</span>
            <span className="font-mono text-[11.5px] text-allow">{bytes(s.bytes_received)}</span><span className="font-mono text-[11.5px] text-info">{bytes(s.bytes_sent)}</span>
            <span className="font-mono text-[11px] text-fg-secondary">{s.cipher ?? 'N/A'}</span>
          </div>
        ))}
      </Table>
      {rows.length === 0 && <Empty icon={Wifi} title="Nenhuma sessão VPN ativa" why="O status do OpenVPN não lista clientes conectados neste momento." next="Sessões aparecem aqui assim que um cliente conecta (atualização a cada 30 s)." />}
      <p className="m-0 text-[11.5px] text-fg-tertiary">Desconectar sessão: desabilitado ({GATE_TIP}). Versão do cliente/TLS: o status-version 2 do servidor não informa peer-info.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ Certificados */
function Certificates({ v, onOpen }: { v: VpnFullView; onOpen: (c: VpnCertView) => void }) {
  const [q, setQ] = useState('');
  const [usage, setUsage] = useState<'all' | 'client' | 'server'>('all');
  const rows = v.certificates.filter((c) => (usage === 'all' || c.usage === usage) && (!q || `${c.common_name} ${c.serial}`.toLowerCase().includes(q.toLowerCase())));
  const cols = 'minmax(220px,1.4fr) 100px 120px 260px 140px 90px 80px 90px';
  return (
    <div className="space-y-2">
      <Toolbar q={q} setQ={setQ} placeholder="CN ou serial…">
        {(['all', 'client', 'server'] as const).map((u) => (
          <button key={u} type="button" aria-pressed={usage === u} onClick={() => setUsage(u)} className={cn('h-7 rounded-md px-2 font-mono text-[10.5px] font-semibold uppercase', usage === u ? 'bg-accent text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)]')}>{u}</button>
        ))}
      </Toolbar>
      <Table cols={cols} head={['CN', 'Status', 'Uso', 'Serial', 'Expira', 'Dias', 'CRL', 'Emissor']}>
        {rows.map((c) => (
          <div key={c.serial} role="row" tabIndex={0} onClick={() => onOpen(c)} className="grid h-[32px] cursor-pointer items-center gap-2 border-b border-subtle px-3 text-[12px] hover:bg-[var(--hover)]" style={{ gridTemplateColumns: cols }}>
            <span className="truncate font-mono text-fg-strong">{c.common_name}</span>
            <SemBadge sem={STATUS_SEM[c.status]}>{c.status}</SemBadge>
            <span className="font-mono text-[11px] text-fg-secondary">{c.usage === 'server' ? 'servidor' : 'cliente VPN'}</span>
            <span className="truncate font-mono text-[10.5px] text-fg-tertiary" title={c.serial}>{c.serial}</span>
            <span className="font-mono text-[11px] text-fg-secondary">{c.expires ? when(c.expires) : 'N/A'}</span>
            <span className={cn('font-mono text-[11px]', c.days_left != null && c.days_left <= v.expiring_threshold_days ? 'text-alert' : 'text-fg-secondary')}>{c.days_left ?? 'N/A'}</span>
            <span className="font-mono text-[11px]">{c.in_crl == null ? 'N/A' : c.in_crl ? <span className="text-drop">na CRL</span> : '—'}</span>
            <span className="truncate font-mono text-[10.5px] text-fg-tertiary">{c.issuer ?? 'N/A'}</span>
          </div>
        ))}
      </Table>
      <p className="m-0 text-[11.5px] text-fg-tertiary">Fonte: index.txt do easy-rsa + CRL publicada. Chaves privadas nunca são lidas nem exibidas.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ CA */
function CaView({ v }: { v: VpnFullView }) {
  const ca = v.ca;
  if (!ca) return <Empty icon={FileKey2} title="Certificado da CA não observado" why="O coletor ainda não leu os metadados públicos da CA." next="Aguarde o próximo ciclo lento (~60 s) após a atualização do pacote." />;
  const issued = v.certificates.length;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel title="Autoridade certificadora" icon={FileKey2}>
        <ul className="space-y-1.5 text-[12.5px]">
          <Row k="Subject" v={ca.subject ?? 'N/A'} /><Row k="Issuer" v={ca.issuer ?? 'N/A'} extra={ca.subject === ca.issuer ? 'autoassinada (raiz)' : undefined} />
          <Row k="Válida de" v={ca.not_before ? when(ca.not_before) : 'N/A'} /><Row k="Válida até" v={ca.not_after ? when(ca.not_after) : 'N/A'} extra={v.pki.ca_days_left != null ? `${v.pki.ca_days_left} dias` : undefined} />
          <Row k="Chave" v={`${ca.public_key_algorithm ?? '?'}${ca.curve ? ` · ${ca.curve}` : ''}${ca.key_bits ? ` · ${ca.key_bits} bit` : ''}`} />
          <Row k="Assinatura" v={ca.signature_algorithm ?? 'N/A'} /><Row k="Serial" v={ca.serial ?? 'N/A'} />
          <Row k="SHA-256" v={ca.fingerprint_sha256 ?? 'N/A'} />
          <Row k="Certificados emitidos" v={String(issued)} extra="segundo o index.txt" />
          <Row k="Chave privada" v="presente no host (não lida)" extra="nunca exibida" />
        </ul>
      </Panel>
      <Panel title="Procedimento atual (mooo-vpn)" icon={ShieldCheck}>
        <p className="m-0 text-[12.5px] text-fg-secondary">Novos clientes hoje: <span className="font-mono">easy-rsa build-client-full &lt;CN&gt; nopass</span>, EC <span className="font-mono">prime256v1</span>, validade 3650 dias, perfil em <span className="font-mono">/var/lib/mooo-vpn/perfis</span> (0600). Esses são os defaults do wizard; qualquer mudança futura será comparada (ATUAL × PROPOSTO) no dry-run antes do gate.</p>
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ Revogação / CRL */
function Revocation({ v }: { v: VpnFullView }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-px overflow-hidden rounded-[10px] bg-[var(--border-subtle)] shadow-[inset_0_0_0_1px_var(--border-subtle)] sm:grid-cols-4">
        {[
          ['Última geração', v.crl?.last_update ? when(v.crl.last_update) : 'N/A'], ['Próxima atualização', v.crl?.next_update ? when(v.crl.next_update) : 'N/A'],
          ['Entradas', v.crl ? String(v.crl.revoked.length) : 'N/A'], ['Status', v.crl ? (v.pki.crl_days_left != null && v.pki.crl_days_left < 0 ? 'EXPIRADA' : 'VÁLIDA') : 'N/A'],
        ].map(([k, val]) => (
          <div key={k} className="bg-surface-1 p-3"><div className="text-[11px] uppercase tracking-[0.07em] text-fg-tertiary">{k}</div><div className="mt-1 font-mono text-[14px] text-fg-strong">{val}</div></div>
        ))}
      </div>
      <Table cols="minmax(200px,1.4fr) 300px 180px 160px 120px" head={['Cliente', 'Serial', 'Revogado em', 'Motivo', 'Na CRL']}>
        {v.revocations.map((r) => (
          <div key={r.serial} className="grid h-[32px] items-center gap-2 border-b border-subtle px-3 text-[12px]" style={{ gridTemplateColumns: 'minmax(200px,1.4fr) 300px 180px 160px 120px' }}>
            <span className="truncate font-mono text-fg-strong">{r.common_name}</span><span className="truncate font-mono text-[10.5px] text-fg-tertiary">{r.serial}</span>
            <span className="font-mono text-[11px]">{r.revoked_at ? when(r.revoked_at) : 'N/A'}</span><span className="font-mono text-[11px] text-fg-secondary">{r.reason ?? 'não informado'}</span>
            <span>{r.in_crl == null ? 'N/A' : r.in_crl ? <SemBadge sem="allow">sim</SemBadge> : <SemBadge sem="drop">não</SemBadge>}</span>
          </div>
        ))}
      </Table>
      {v.revocations.length === 0 && <Empty icon={Ban} title="Nenhum certificado revogado" why="O index.txt não tem entradas R." next="Revogações aparecerão aqui com o status de publicação na CRL." />}
    </div>
  );
}

/* ------------------------------------------------------------------ Servidor (sanitizado) */
function ServerView({ v }: { v: VpnFullView }) {
  const s = v.server;
  if (!s) return <Empty icon={Server} title="Configuração do servidor não observada" why="O coletor ainda não leu a configuração sanitizada." next="Aguarde o próximo ciclo lento após a atualização." />;
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel title="Resumo" icon={Server}>
        <ul className="space-y-1.5 text-[12.5px]">
          <Row k="Transporte" v={`${s.proto ?? '?'} / ${s.port ?? '?'}`} /><Row k="Dispositivo" v={`${s.dev ?? '?'} (topology ${s.topology ?? '?'})`} />
          <Row k="Pool" v={s.network ?? 'N/A'} extra={s.max_clients ? `máx ${s.max_clients}` : undefined} />
          <Row k="Rotas empurradas" v={s.pushed_routes.join(', ') || 'nenhuma'} /><Row k="DNS empurrado" v={s.pushed_dns.join(', ') || 'nenhum'} />
          <Row k="Data ciphers" v={s.data_ciphers.join(', ') || 'N/A'} /><Row k="TLS mínimo" v={s.tls_version_min ?? 'padrão do OpenVPN'} />
          <Row k="crl-verify" v={s.crl_verify ? 'ativo' : 'AUSENTE'} /><Row k="Gerência" v={s.management ?? 'N/A'} />
          <Row k="Segredos" v={s.secrets_present.length ? s.secrets_present.map((x) => `${x}: presente`).join(' · ') : 'nenhum declarado'} extra="valores nunca exibidos" />
        </ul>
      </Panel>
      <Panel title="Diretivas (allowlist sanitizada)" icon={FileKey2}>
        <pre className="m-0 max-h-[420px] overflow-auto font-mono text-[11.5px] leading-relaxed text-fg">{s.directives.map((d) => `${d.name} ${d.value}`).join('\n')}</pre>
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ Wizard (dry-run) */
const STEPS = ['Identidade', 'Certificado', 'Acesso', 'Rotas', 'DNS', 'Perfil', 'Revisão'];
function ClientWizard({ open, onClose, v, procedure }: { open: boolean; onClose: () => void; v?: VpnFullView; procedure: string }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const m = useVpnDryRun();
  const valid = /^[A-Za-z0-9._-]{2,40}$/.test(name.replace(/^InfraMais-/, ''));
  const exists = v?.clients.some((c) => c.common_name === `InfraMais-${name.replace(/^InfraMais-/, '')}`);
  const close = () => { onClose(); setStep(0); setName(''); setDesc(''); m.reset(); };
  return (
    <Sheet open={open} onClose={close} title="Novo cliente VPN" subtitle="Simulação do procedimento real (gate fechado)">
      <ol className="mb-4 flex flex-wrap gap-1">
        {STEPS.map((s, i) => (
          <li key={s}><button type="button" disabled={i > 0 && !valid} onClick={() => setStep(i)} className={cn('flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px]', i === step ? 'bg-[var(--active)] text-fg-strong' : 'text-fg-tertiary hover:text-fg disabled:opacity-50')}>
            <span className={cn('grid size-4 place-items-center rounded-full font-mono text-[9.5px]', i < step ? 'bg-allow text-[var(--fg-on-accent)]' : 'bg-surface-3')}>{i + 1}</span>{s}
          </button></li>
        ))}
      </ol>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.16 }} className="space-y-3 text-[12.5px]">
          {step === 0 && (
            <>
              <Field label="Nome do cliente" hint="Vira o CN InfraMais-<nome> (padrão do mooo-vpn).">
                <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="joaosilva" className="h-8 w-full rounded-md bg-surface-2 px-2 font-mono text-[12.5px] text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]" />
              </Field>
              {name && !valid && <p className="m-0 text-drop">2–40 caracteres: letras, números, . _ -</p>}
              {exists && <p className="m-0 text-alert">Já existe um certificado com este CN.</p>}
              <Field label="Descrição (opcional)"><input value={desc} onChange={(e) => setDesc(e.target.value)} className="h-8 w-full rounded-md bg-surface-2 px-2 text-[12.5px] shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none" /></Field>
            </>
          )}
          {step === 1 && (
            <ul className="space-y-1.5"><Row k="Modo" v="Gerar novo certificado (easy-rsa build-client-full, nopass)" /><Row k="CA" v={v?.ca?.subject ?? 'N/A'} extra={v?.ca?.not_after ? `até ${when(v.ca.not_after)}` : undefined} />
              <Row k="Chave" v={`EC ${v?.ca?.curve ?? 'prime256v1'}`} extra="igual ao procedimento atual" /><Row k="Validade" v="3650 dias" extra="procedimento atual" /><Row k="Uso" v="TLS client auth (cliente VPN)" /></ul>
          )}
          {step === 2 && <p className="m-0 text-fg-secondary">Acesso por cliente não é diferenciado hoje (sem ccd por cliente observado): o cliente recebe as rotas do servidor e as políticas de firewall da origem <span className="font-mono">tun0</span> / {v?.server?.network ?? 'pool VPN'} se aplicam. <a className="text-info" href="/firewall/rules?q=tun0">Ver regras do tun0 →</a></p>}
          {step === 3 && <ul className="space-y-1.5">{(v?.server?.pushed_routes.length ? v.server.pushed_routes : ['nenhuma']).map((r) => <Row key={r} k="Rota empurrada" v={r} extra="herdada do servidor" />)}</ul>}
          {step === 4 && <ul className="space-y-1.5">{(v?.server?.pushed_dns.length ? v.server.pushed_dns : ['nenhum']).map((r) => <Row key={r} k="DNS" v={r} extra="herdado do servidor" />)}</ul>}
          {step === 5 && (
            <div className="rounded-md p-3" style={{ background: 'var(--alert-bg)' }}>
              <p className="m-0 font-medium text-alert">Este perfil contém material de autenticação. Trate como credencial.</p>
              <p className="m-0 mt-1 text-fg-secondary">Formato: <span className="font-mono">.ovpn</span> com certificado e chave do cliente inline. Download futuro: link de uso único, com expiração e auditoria. QR não se aplica a .ovpn.</p>
            </div>
          )}
          {step === 6 && (
            <div className="space-y-3">
              <ul className="space-y-1.5"><Row k="CN" v={`InfraMais-${name.replace(/^InfraMais-/, '')}`} /><Row k="Procedimento" v={procedure || 'mooo-vpn'} /><Row k="Execução" v="DRY-RUN (nada será criado)" /></ul>
              <button type="button" disabled={!valid || m.isPending} onClick={() => m.mutate({ action: 'create', name })} className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[12.5px] font-medium text-[var(--fg-on-accent)] disabled:opacity-50">
                <Play className="size-3.5" /> {m.isPending ? 'Simulando…' : 'Simular criação'}
              </button>
              {m.error && <ErrorState error={m.error} what="simular" />}
              {m.data && <DryRunResult d={m.data} />}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      <footer className="mt-5 flex items-center justify-between border-t border-subtle pt-3">
        <button type="button" disabled={step === 0} onClick={() => setStep((s) => s - 1)} className="h-8 rounded-md px-3 text-[12.5px] text-fg-secondary hover:bg-[var(--hover)] disabled:opacity-40">Voltar</button>
        {step < STEPS.length - 1 && <button type="button" disabled={!valid} onClick={() => setStep((s) => s + 1)} className="flex h-8 items-center gap-1 rounded-md bg-surface-3 px-3 text-[12.5px] text-fg-strong disabled:opacity-40">Próximo <ChevronRight className="size-3.5" /></button>}
      </footer>
    </Sheet>
  );
}

function DryRunResult({ d }: { d: { executed: false; possible: boolean; cn: string; reason?: string; steps: { order: number; description: string; command: string; files: string[]; effect: string }[] } }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5"><SemBadge sem="candidate">executed: false</SemBadge><SemBadge sem="unknown">{d.cn}</SemBadge>{!d.possible && <SemBadge sem="alert">não possível</SemBadge>}</div>
      {!d.possible && d.reason && <p className="m-0 text-alert">{d.reason}</p>}
      <ol className="m-0 list-none space-y-2 p-0">
        {d.steps.map((s) => (
          <motion.li key={s.order} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: s.order * 0.05 }} className="rounded-md bg-surface-2 p-2 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
            <div className="text-[12.5px] font-medium text-fg-strong">{s.order}. {s.description}</div>
            <pre className="m-0 mt-1 overflow-auto font-mono text-[11px] text-fg">{s.command}</pre>
            <div className="mt-1 text-[11px] text-fg-tertiary">Arquivos: {s.files.join('; ') || '—'} · Efeito: {s.effect}</div>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

/* ------------------------------------------------------------------ Revogar (dry-run) */
function RevokeDialog({ client, onClose }: { client: VpnClientView | null; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const m = useVpnDryRun();
  const close = () => { setReason(''); m.reset(); onClose(); };
  return (
    <Dialog.Root open={!!client} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/55" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-1/2 z-[61] max-h-[85vh] w-[min(560px,94vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-strong bg-surface-1 p-4 shadow-[var(--shadow-float)]">
          {client && (
            <div className="space-y-3 text-[12.5px]">
              <Dialog.Title className="m-0 flex items-center gap-2 text-[15px] font-semibold text-fg-strong"><Ban className="size-4 text-drop" /> Revogar cliente (simulação)</Dialog.Title>
              <ul className="space-y-1.5"><Row k="Cliente" v={client.common_name} /><Row k="Certificado" v={client.serial} /><Row k="Sessões ativas" v={String(client.sessions.length)} extra={client.sessions.length ? 'seriam desconectadas (kill na gerência)' : undefined} /></ul>
              <p className="m-0 text-fg-secondary">Fluxo real futuro: REQUEST → DRY RUN → APPROVE → BACKUP → REVOKE → CRL UPDATE → VERIFY → DISCONNECT → AUDIT.</p>
              <label className="block"><span className="mb-1 block text-[11.5px] text-fg-tertiary">Motivo (obrigatório)</span>
                <input value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 w-full rounded-md bg-surface-2 px-2 shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none" placeholder="ex.: colaborador desligado" /></label>
              <div className="flex justify-end gap-2">
                <Dialog.Close className="h-8 rounded-md px-3 text-fg-secondary hover:bg-[var(--hover)]">Cancelar</Dialog.Close>
                <button type="button" disabled={reason.trim().length < 3 || m.isPending} onClick={() => m.mutate({ action: 'revoke', name: client.common_name.replace(/^InfraMais-/, '') })}
                  className="flex h-8 items-center gap-1.5 rounded-md bg-drop px-3 font-medium text-[var(--fg-on-accent)] disabled:opacity-50"><Play className="size-3.5" /> Simular revogação</button>
              </div>
              {m.error && <ErrorState error={m.error} what="simular a revogação" />}
              {m.data && <DryRunResult d={m.data} />}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ClientDrawer({ client, onClose, onRevoke }: { client: VpnClientView | null; onClose: () => void; onRevoke: (c: VpnClientView) => void }) {
  return (
    <Sheet open={!!client} onClose={onClose} title={client?.common_name ?? ''} subtitle="VPN / Clientes">
      {client && (
        <div className="space-y-4 text-[12.5px]">
          <div className="flex items-center gap-2"><SemBadge sem={STATUS_SEM[client.status]}>{client.status}</SemBadge><span className="font-mono text-fg-tertiary">certificado {client.certificate_status}</span></div>
          <ul className="space-y-1.5"><Row k="Serial" v={client.serial} /><Row k="Expira" v={client.expires ? when(client.expires) : 'N/A'} extra={client.days_left != null ? `${client.days_left} dias` : undefined} />
            <Row k="Revogado em" v={client.revoked_at ? when(client.revoked_at) : '—'} /><Row k="Emitido em" v="N/A" extra="não registrado no index.txt" /></ul>
          <section><h3 className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-fg-tertiary">Sessões</h3>
            {client.sessions.length === 0 ? <p className="m-0 text-fg-tertiary">Sem sessão ativa agora.</p> : client.sessions.map((s) => (
              <ul key={s.real_address} className="space-y-1"><Row k="IP real" v={s.real_address} /><Row k="IP virtual" v={s.virtual_address} /><Row k="Desde" v={s.connected_since} /><Row k="RX / TX" v={`${bytes(s.bytes_received)} / ${bytes(s.bytes_sent)}`} /><Row k="Cipher" v={s.cipher ?? 'N/A'} /></ul>
            ))}
          </section>
          <section><h3 className="mb-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-fg-tertiary">Acesso de rede</h3>
            <a className="text-info" href={`/firewall/rules?q=tun0`}>Regras de firewall aplicáveis ao tun0 →</a></section>
          {client.status !== 'REVOKED' && <button type="button" onClick={() => onRevoke(client)} className="h-8 rounded-md px-3 text-drop shadow-[inset_0_0_0_1px_var(--drop-line)] hover:bg-[var(--drop-bg)]">Revogar (simular)</button>}
        </div>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ peças */
function Sheet({ open, onClose, title, subtitle, children }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount><motion.div className="fixed inset-0 z-[60] bg-black/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} /></Dialog.Overlay>
            <Dialog.Content asChild forceMount aria-describedby={undefined}>
              <motion.aside className="fixed inset-y-0 right-0 z-[61] flex w-[min(640px,100vw)] flex-col border-l border-strong bg-surface-1 shadow-[var(--shadow-float)] outline-none"
                initial={{ x: 48, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 48, opacity: 0 }} transition={{ duration: 0.22, ease }}>
                <header className="flex min-h-12 items-center gap-2 border-b border-subtle px-4">
                  <div className="min-w-0"><div className="font-mono text-[10.5px] text-fg-tertiary">{subtitle}</div><Dialog.Title className="m-0 truncate font-mono text-[14px] font-semibold text-fg-strong">{title}</Dialog.Title></div>
                  <span className="flex-1" />
                  <Dialog.Close className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)]" aria-label="Fechar"><X className="size-4" /></Dialog.Close>
                </header>
                <div className="flex-1 overflow-y-auto p-4">{children}</div>
              </motion.aside>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
function Panel({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section className="rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
      <header className="flex h-9 items-center gap-2 border-b border-subtle px-3"><Icon className="size-3.5 text-fg-tertiary" /><h2 className="m-0 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-secondary">{title}</h2></header>
      <div className="p-3">{children}</div>
    </section>
  );
}
function Row({ k, v, extra }: { k: string; v: string; extra?: string }) {
  return <li className="grid grid-cols-[150px_minmax(0,1fr)] gap-2"><span className="text-fg-tertiary">{k}</span><span className="min-w-0 break-words font-mono text-fg-strong">{v}{extra && <span className="ml-2 font-sans text-[11.5px] text-fg-tertiary">{extra}</span>}</span></li>;
}
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1 block text-[11.5px] font-medium text-fg-secondary">{label}</span>{children}{hint && <span className="mt-1 block text-[11px] text-fg-tertiary">{hint}</span>}</label>;
}
function Toolbar({ q, setQ, placeholder, children }: { q: string; setQ: (s: string) => void; placeholder: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative flex h-8 min-w-[240px] flex-1 items-center sm:max-w-[380px]">
        <Search className="pointer-events-none absolute left-2.5 size-3.5 text-fg-tertiary" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label="Buscar" className="h-8 w-full rounded-md bg-surface-2 pl-8 pr-2 font-mono text-[12px] text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none placeholder:font-sans placeholder:text-fg-tertiary focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]" />
      </label>
      {children}
    </div>
  );
}
function Table({ cols, head, children }: { cols: string; head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-auto rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
      <div className="min-w-[1040px]">
        <div className="sticky top-0 grid h-8 items-center gap-2 border-b border-subtle bg-surface-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary" style={{ gridTemplateColumns: cols }}>{head.map((h) => <span key={h}>{h}</span>)}</div>
        <div className="max-h-[calc(100vh-300px)] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
function Empty({ icon: Icon, title, why, next }: { icon: LucideIcon; title: string; why: string; next: string }) {
  return (
    <div className="flex items-start gap-3 rounded-[10px] bg-surface-1 p-6 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
      <Icon className="mt-0.5 size-5 text-fg-tertiary" />
      <div><div className="text-[13px] font-medium text-fg-strong">{title}</div><div className="text-[12px] text-fg-secondary">{why}</div><div className="mt-0.5 text-[12px] text-fg-tertiary">{next}</div></div>
    </div>
  );
}
