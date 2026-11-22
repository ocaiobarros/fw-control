/*
 * VPN com login do Active Directory: conectados, desconectar, histórico (logins/recusas/sessões),
 * usuários liberados (GG_VPN_Usuarios), perfil único, política de login duplicado e relatório CSV por usuário/período.
 */
import * as Dialog from '@radix-ui/react-dialog';
import { Download, FileSpreadsheet, Info, LogOut, ShieldCheck, Users, UserX, Wifi } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
import { useVpnAd, useVpnAdDisconnect, useVpnAdHistory } from '../../api/observed';
import type { VpnAdConnected } from '../../api/types';
import { ErrorState } from '../../design-system';
import { API_BASE } from '../../lib/api';
import { bytes } from '../../lib/format';
import { cn, SemBadge, Shimmer, StatusDot, Tip, type Sem } from '../../ui/primitives';
import { TabBar } from '../../ui/page';
import { ldapState, VpnAdConfig } from './VpnAdConfig';

const fmt = (us: number | null | undefined) => (us ? new Date(us / 1000).toLocaleString('pt-BR', { hour12: false }) : '—');
const dur = (s: number | null | undefined) => (s == null ? '—' : s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}min` : `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`);
const EV_SEM: Record<string, Sem> = { CONNECT: 'allow', DISCONNECT: 'unknown', AUTH_OK: 'allow', AUTH_FAIL: 'drop' };

export function VpnAdPanel() {
  const [sub, setSub] = useState<'view' | 'config'>('view');
  return (
    <div className="space-y-3">
      <TabBar id="vpnad" value={sub} onChange={setSub} tabs={[{ id: 'view', label: 'Visão' }, { id: 'config', label: 'Configuração do AD' }]} />
      {sub === 'view' ? <VpnAdView /> : <VpnAdConfig />}
    </div>
  );
}

function VpnAdView() {
  const q = useVpnAd();
  const [user, setUser] = useState('');
  const [hours, setHours] = useState(72);
  const h = useVpnAdHistory(user || undefined, hours);
  const [kill, setKill] = useState<VpnAdConnected | null>(null);
  const v = q.data;
  if (q.isLoading) return <div className="space-y-2">{[0, 1, 2].map((i) => <Shimmer key={i} className="h-16" />)}</div>;
  if (q.error) return <ErrorState error={q.error} what="ler a VPN com login do Active Directory" onRetry={() => void q.refetch()} />;
  if (!v) return null;
  const up = v.unit_state === 'active';
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] bg-[var(--border-subtle)] shadow-[inset_0_0_0_1px_var(--border-subtle)] md:grid-cols-5">
        {([['VPN', 'Login com Active Directory', undefined], ['Serviço', (v.unit_state ?? 'UNKNOWN').toUpperCase(), up ? 'allow' : 'drop'], ['Transporte', v.server ? `${v.server.proto?.toUpperCase()}/${v.server.port} · ${v.server.dev}` : 'N/A', undefined],
          ['Rede', v.server?.network ?? 'N/A', undefined], ['Conectados', v.connected ? String(v.connected.length) : 'N/A', 'inspect']] as [string, string, Sem | undefined][]).map(([k, val, sem]) => (
          <div key={k} className="bg-surface-1 p-3"><div className="text-[11px] uppercase tracking-[0.07em] text-fg-tertiary">{k}</div>
            <div className="mt-1 font-mono text-[15px] font-semibold text-fg-strong" style={sem ? { color: `var(--${sem})` } : undefined}>{val}</div></div>
        ))}
      </div>

      <Panel title="Conectados agora" icon={Wifi} right={<span className="font-mono text-[11px] text-fg-tertiary">usuário do Active Directory = nome da conexão</span>}>
        {!v.connected ? <p className="m-0 text-[12px] text-fg-tertiary">Status da instância ainda não observado.</p> : v.connected.length === 0 ? (
          <p className="m-0 text-[12px] text-fg-secondary">Ninguém conectado na VPN com login do Active Directory agora.</p>
        ) : (
          <Grid cols="minmax(150px,1fr) minmax(150px,1.2fr) 150px 120px 150px 90px 90px 120px" head={['Usuário', 'Nome', 'IP público', 'IP da VPN', 'Desde', 'RX', 'TX', '']}>
            <AnimatePresence initial={false}>
              {v.connected.map((c) => (
                <motion.div key={c.user + c.real_address} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 20 }}
                  className="grid h-[34px] items-center gap-2 border-b border-subtle px-3 text-[12px]" style={{ gridTemplateColumns: 'minmax(150px,1fr) minmax(150px,1.2fr) 150px 120px 150px 90px 90px 120px' }}>
                  <span className="flex items-center gap-2"><StatusDot sem="allow" live /><span className="truncate font-mono text-fg-strong">{c.user}</span></span>
                  <span className="truncate">{c.display_name ?? <Tip content={`Nome completo indisponível: ${ldapState(v.members.state).text}`}><span className="text-fg-tertiary">N/A</span></Tip>}</span>
                  <span className="truncate font-mono">{c.real_address.split(':')[0]}</span><span className="font-mono">{c.virtual_address}</span>
                  <span className="font-mono text-[11px] text-fg-secondary">{c.connected_since}</span>
                  <span className="font-mono text-[11px] text-allow">{bytes(c.bytes_received)}</span><span className="font-mono text-[11px] text-info">{bytes(c.bytes_sent)}</span>
                  <button type="button" onClick={() => setKill(c)} className="flex items-center gap-1 justify-self-end rounded px-2 py-0.5 text-[11.5px] text-drop hover:bg-[var(--drop-bg)]"><LogOut className="size-3.5" />Desconectar</button>
                </motion.div>
              ))}
            </AnimatePresence>
          </Grid>
        )}
      </Panel>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Histórico (logins, recusas e sessões)" icon={ShieldCheck}
          right={<div className="flex items-center gap-2">
            <input value={user} onChange={(e) => setUser(e.target.value.toLowerCase())} placeholder="usuário" aria-label="Filtrar usuário" className="h-7 w-36 rounded-md bg-surface-2 px-2 font-mono text-[11.5px] shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none" />
            <select aria-label="Período" value={hours} onChange={(e) => setHours(Number(e.target.value))} className="h-7 rounded-md bg-surface-2 px-1.5 font-mono text-[11px] shadow-[inset_0_0_0_1px_var(--border-subtle)]">
              {[[24, '24 h'], [72, '3 dias'], [168, '7 dias'], [720, '30 dias']].map(([v2, l]) => <option key={v2} value={v2}>{l}</option>)}
            </select>
            <a href={`${API_BASE}/vpn/ad/report.csv?from_hours=${hours}${user ? `&user=${encodeURIComponent(user)}` : ''}`} className="flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] text-info shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:bg-[var(--hover)]"><FileSpreadsheet className="size-3.5" />CSV</a>
          </div>}>
          {h.isLoading ? <Shimmer className="h-24" /> : (h.data?.events.length ?? 0) === 0 ? (
            <p className="m-0 text-[12px] text-fg-secondary">Nenhum evento no período. Logins aceitos/recusados e sessões aparecem aqui a partir do syslog (openvpn-auth-ad / openvpn-session-ad).</p>
          ) : (
            <ul className="m-0 max-h-[360px] list-none space-y-0.5 overflow-auto p-0">
              {h.data!.events.slice(0, 300).map((e, i) => (
                <li key={`${e.ts_us}-${i}`} className="grid grid-cols-[150px_100px_150px_minmax(0,1fr)] items-center gap-2 rounded px-2 py-1 font-mono text-[11.5px] hover:bg-[var(--hover)]">
                  <span className="text-fg-tertiary">{fmt(e.ts_us)}</span>
                  <SemBadge sem={EV_SEM[e.type]}>{e.type === 'AUTH_FAIL' ? 'recusado' : e.type === 'AUTH_OK' ? 'login ok' : e.type === 'CONNECT' ? 'conectou' : 'desconectou'}</SemBadge>
                  <span className="truncate text-fg-strong">{e.user ?? '?'}</span>
                  <span className="truncate text-fg-secondary">{e.type === 'AUTH_FAIL' ? e.reason_text : e.type === 'DISCONNECT' ? `${e.vpn_ip ?? ''} · ${dur(e.duration_s)} · ↓${bytes(e.rx)} ↑${bytes(e.tx)}` : `${e.real_ip ?? ''}${e.vpn_ip ? ` → ${e.vpn_ip}` : ''}`}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Usuários liberados (GG_VPN_Usuarios)" icon={Users}>
          {v.members.state === 'OK' && <p className="m-0 mb-1 font-mono text-[11px] text-fg-tertiary">{v.members.items.length} liberado(s){v.members.ms != null ? ` · consulta em ${v.members.ms} ms` : ''}</p>}
          {v.members.state === 'OK' ? (
            <ul className="m-0 max-h-[360px] list-none space-y-0.5 overflow-auto p-0">
              {v.members.items.map((m) => (
                <li key={m.user} className="flex items-center gap-2 rounded px-2 py-1 text-[12px] hover:bg-[var(--hover)]">
                  <StatusDot sem={m.disabled || m.locked ? 'drop' : 'allow'} /><span className="truncate text-fg-strong">{m.display_name ?? m.user}</span><span className="font-mono text-fg-tertiary">({m.user})</span>
                  <span className="flex-1" />{m.disabled && <SemBadge sem="drop">desativada</SemBadge>}{m.locked && <SemBadge sem="alert">bloqueada</SemBadge>}{m.must_change_password && <SemBadge sem="alert">trocar senha</SemBadge>}
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex items-start gap-2 text-[12px]"><UserX className="mt-0.5 size-4 shrink-0 text-alert" />
              <div><div className="font-medium text-fg-strong"><SemBadge sem={ldapState(v.members.state).sem}>{v.members.state}</SemBadge> {ldapState(v.members.state).text}{v.members.ad_code ? ` · data ${v.members.ad_code} (${v.members.ad_reason})` : ''}</div>
                <div className="text-fg-secondary">A lista usa a conta de consulta SOMENTE LEITURA. O login da VPN não depende dela. Veja e teste em Configuração do AD.</div></div></div>
          )}
          <div className="mt-3 space-y-1 border-t border-subtle pt-2 text-[12px]">
            <p className="m-0"><b className="text-allow">Liberar:</b> <span className="text-fg-secondary">{v.how_to.grant}</span></p>
            <p className="m-0"><b className="text-drop">Cortar:</b> <span className="text-fg-secondary">{v.how_to.revoke}</span></p>
          </div>
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Perfil único" icon={Download}>
          <p className="m-0 text-[12px] text-fg-secondary">O mesmo arquivo para todos: o usuário entra com o login e a senha do Active Directory. Sem certificado pessoal.</p>
          <p className="m-0 mt-1 rounded p-2 text-[11.5px] text-alert" style={{ background: 'var(--alert-bg)' }}>Contém a chave tls-crypt da VPN: trate como credencial e distribua só por canal interno.</p>
          {v.profile_available ? <a href={`${API_BASE}/vpn/ad/profile`} className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[12.5px] font-medium text-[var(--fg-on-accent)]"><Download className="size-3.5" />InfraMais-VPN-AD.ovpn</a>
            : <p className="m-0 mt-2 text-[12px] text-fg-tertiary">Perfil ainda não publicado.</p>}
        </Panel>
        <Panel title="Login duplicado" icon={Info}>
          <p className="m-0 font-mono text-[12.5px] text-fg-strong">{v.duplicate_login_policy ?? 'N/A'}</p>
          <p className="m-0 mt-1 text-[12px] text-fg-secondary">Padrão escolhido: a sessão nova derruba a anterior (sem <code>duplicate-cn</code>). Mudar exige reiniciar só esta VPN (a VPN por certificado não é afetada), com aprovação.</p>
        </Panel>
        <Panel title="Segundo fator (TOTP)" icon={ShieldCheck}>
          <SemBadge sem="candidate">fase 2</SemBadge>
          <p className="m-0 mt-1 text-[12px] text-fg-secondary">Cadastro por QR code e período de adoção configurável. Ainda não ativo: hoje o login é senha do AD + bloqueio do fail2ban (5 falhas/10 min = 1 h na porta 1195).</p>
        </Panel>
      </div>
      <DisconnectDialog c={kill} onClose={() => setKill(null)} />
    </div>
  );
}

function DisconnectDialog({ c, onClose }: { c: VpnAdConnected | null; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const m = useVpnAdDisconnect();
  const close = () => { setReason(''); m.reset(); onClose(); };
  return (
    <Dialog.Root open={!!c} onOpenChange={(o) => !o && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/55" />
        <Dialog.Content aria-describedby={undefined} className="fixed left-1/2 top-1/2 z-[61] w-[min(520px,94vw)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-strong bg-surface-1 p-4 shadow-[var(--shadow-float)]">
          {c && (
            <div className="space-y-3 text-[12.5px]">
              <Dialog.Title className="m-0 flex items-center gap-2 text-[15px] font-semibold text-fg-strong"><LogOut className="size-4 text-drop" /> Desconectar {c.user}</Dialog.Title>
              <p className="m-0 text-fg-secondary">Encerra a sessão deste usuário na VPN com Active Directory. A VPN por certificado não é afetada. Se a conta continuar liberada no AD, o usuário pode reconectar — para cortar de vez, desative a conta ou tire do grupo.</p>
              <label className="block"><span className="mb-1 block text-[11.5px] text-fg-tertiary">Motivo (obrigatório, vai para a auditoria)</span>
                <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 w-full rounded-md bg-surface-2 px-2 shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none" /></label>
              {m.error && <ErrorState error={m.error} what="desconectar" />}
              {m.data && <p className="m-0 text-allow">Sessão de {m.data.disconnected} encerrada.</p>}
              <div className="flex justify-end gap-2">
                <Dialog.Close className="h-8 rounded-md px-3 text-fg-secondary hover:bg-[var(--hover)]">{m.data ? 'Fechar' : 'Cancelar'}</Dialog.Close>
                {!m.data && <button type="button" disabled={reason.trim().length < 3 || m.isPending} onClick={() => m.mutate({ user: c.user, reason })}
                  className="h-8 rounded-md bg-drop px-3 font-medium text-[var(--fg-on-accent)] disabled:opacity-50">{m.isPending ? 'Desconectando…' : 'Desconectar (pede senha + MFA)'}</button>}
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Panel({ title, icon: Icon, right, children }: { title: string; icon: typeof Info; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
      <header className="flex min-h-9 flex-wrap items-center gap-2 border-b border-subtle px-3 py-1"><Icon className="size-3.5 text-fg-tertiary" /><h2 className="m-0 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-secondary">{title}</h2><span className="flex-1" />{right}</header>
      <div className="p-3">{children}</div>
    </section>
  );
}
function Grid({ cols, head, children }: { cols: string; head: string[]; children: ReactNode }) {
  const h = useMemo(() => head, [head]);
  return (
    <div className="overflow-auto"><div className="min-w-[1000px]">
      <div className={cn('grid h-8 items-center gap-2 border-b border-subtle bg-surface-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary')} style={{ gridTemplateColumns: cols }}>{h.map((x, i) => <span key={i}>{x}</span>)}</div>
      {children}
    </div></div>
  );
}
