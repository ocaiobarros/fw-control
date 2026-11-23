/* VPN → Logs: histórico de conexões por usuário (journald 90 dias, reconciliado com o status atual) + log ao vivo do servidor. */
import { FileSpreadsheet, History, ScrollText, Search, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { useHostLogs, useVpnHistory } from '../../api/observed';
import { ErrorState } from '../../design-system';
import { API_BASE } from '../../lib/api';
import { bytes } from '../../lib/format';
import { Kpis, Panel } from '../../ui/page';
import { cn, SemBadge, Shimmer, StatusDot } from '../../ui/primitives';

const dt = (us: number | null | undefined) => (us ? new Date(us / 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const dur = (s: number | null | undefined) => {
  if (s == null) return 'N/A';
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : m ? `${m} min` : `${s} s`;
};
const PERIODS = [{ h: 24, l: '24 h' }, { h: 24 * 7, l: '7 dias' }, { h: 24 * 30, l: '30 dias' }, { h: 24 * 90, l: '90 dias' }];
const SERVER_UNIT = 'openvpn-server@infra.service';

export function VpnLogs() {
  const [hours, setHours] = useState(24 * 7);
  const [user, setUser] = useState('');
  const h = useVpnHistory(hours, user);
  const [q, setQ] = useState('');
  const log = useHostLogs({ unit: SERVER_UNIT, q: q || undefined, limit: 200 }, true);
  const users = h.data?.users ?? [];
  const totalTime = useMemo(() => users.reduce((a, u) => a + u.seconds, 0), [users]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1">{PERIODS.map((p) => (
          <button key={p.h} type="button" aria-pressed={hours === p.h} onClick={() => setHours(p.h)}
            className={cn('h-7 rounded-md px-2.5 text-[11.5px] font-medium', hours === p.h ? 'bg-accent text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)]')}>{p.l}</button>
        ))}</div>
        <select value={user} onChange={(e) => setUser(e.target.value)} aria-label="Usuário" className="h-7 rounded-md bg-surface-2 px-2 font-mono text-[11.5px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <option value="">todos os usuários</option>
          {[...new Set([...(h.data?.users ?? []).map((u) => u.user), ...(user ? [user] : [])])].sort().map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <span className="flex-1" />
        <a href={`${API_BASE}/vpn/history.csv?since_hours=${hours}${user ? `&user=${encodeURIComponent(user)}` : ''}`} className="flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] text-info shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:bg-[var(--hover)]"><FileSpreadsheet className="size-3.5" />Relatório CSV</a>
      </div>
      {h.isLoading && <Shimmer className="h-40" />}
      {h.error && <ErrorState error={h.error} what="ler o histórico da VPN" />}
      {h.data && (
        <>
          <Kpis items={[
            { label: 'conexões no período', value: h.data.total_sessions },
            { label: 'usuários distintos', value: users.length },
            { label: 'tempo total conectado', value: dur(totalTime), hint: 'soma das sessões com início e fim registrados' },
            { label: 'abertas agora', value: h.data.sessions.filter((s) => s.open).length, sem: 'inspect' },
            { label: 'rejeitadas', value: h.data.rejected.length, sem: h.data.rejected.length ? 'alert' : undefined, hint: 'certificado revogado ou inválido' },
          ]} />
          {!user && users.length > 0 && (
            <Panel title="Por usuário" icon={Users} bodyClass="p-0">
              <div className="overflow-auto">
                <div className="grid min-w-[640px] grid-cols-[minmax(180px,1fr)_90px_120px_150px_minmax(160px,1fr)] gap-2 border-b border-subtle px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-fg-tertiary"><span>Usuário</span><span className="text-right">Conexões</span><span className="text-right">Tempo</span><span>Última</span><span>IPs de origem</span></div>
                {users.map((u, i) => (
                  <motion.button key={u.user} type="button" onClick={() => setUser(u.user)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 20) * 0.015 }}
                    className="grid w-full min-w-[640px] grid-cols-[minmax(180px,1fr)_90px_120px_150px_minmax(160px,1fr)] items-center gap-2 border-b border-subtle px-3 py-1 text-left font-mono text-[12px] hover:bg-[var(--hover)]">
                    <span className="truncate text-fg-strong">{u.user}</span><span className="text-right">{u.sessions}</span><span className="text-right text-fg-secondary">{dur(u.seconds)}</span>
                    <span className="text-fg-secondary">{dt(u.last_start_us)}</span><span className="truncate text-fg-tertiary" title={u.ips.join(', ')}>{u.ips.join(', ')}</span>
                  </motion.button>
                ))}
              </div>
            </Panel>
          )}
          <Panel title={user ? `Conexões de ${user}` : 'Conexões'} icon={History} bodyClass="p-0" right={<span className="font-mono text-[11px] text-fg-tertiary">{h.data.sessions.length < h.data.total_sessions ? `mostrando ${h.data.sessions.length} de ${h.data.total_sessions}` : `${h.data.total_sessions}`}</span>}>
            {h.data.sessions.length === 0 ? <p className="m-0 p-4 text-[12px] text-fg-tertiary">Nenhuma conexão no período{user ? ' para este usuário' : ''}. Os registros começam em {dt(h.data.first_event_us)}.</p> : (
              <div className="max-h-[60vh] overflow-auto">
                <div className="sticky top-0 grid min-w-[900px] grid-cols-[minmax(160px,1fr)_130px_120px_120px_120px_100px_minmax(180px,1.2fr)] gap-2 border-b border-subtle bg-surface-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-fg-tertiary">
                  <span>Usuário</span><span>IP público</span><span>IP na VPN</span><span>Início</span><span>Fim</span><span>Duração</span><span>Encerramento</span>
                </div>
                {h.data.sessions.map((s) => (
                  <div key={`${s.user}${s.start_us}${s.real}`} className="grid min-w-[900px] grid-cols-[minmax(160px,1fr)_130px_120px_120px_120px_100px_minmax(180px,1.2fr)] items-center gap-2 border-b border-subtle px-3 py-1 font-mono text-[12px]">
                    <span className="flex min-w-0 items-center gap-1.5"><StatusDot sem={s.open ? 'allow' : 'unknown'} live={!!s.open} /><span className="truncate text-fg-strong">{s.user}</span></span>
                    <span className="text-fg-secondary">{s.real_ip}</span><span>{s.vpn_ip ?? '—'}</span><span className="text-fg-secondary">{dt(s.start_us)}</span>
                    <span className="text-fg-secondary">{s.open ? <SemBadge sem="allow">conectado</SemBadge> : s.end_unknown ? <span className="text-fg-tertiary">não registrado</span> : dt(s.end_us)}</span>
                    <span>{s.open ? <span className="text-fg-tertiary">↓{bytes(s.rx)} ↑{bytes(s.tx)}</span> : dur(s.duration_s)}</span>
                    <span className="truncate text-[11.5px] text-fg-tertiary" title={s.end_reason}>{s.open ? 'em andamento' : s.end_reason ?? '—'}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="m-0 border-t border-subtle px-3 py-2 text-[11.5px] text-fg-tertiary">{h.data.note}</p>
          </Panel>
          {h.data.rejected.length > 0 && (
            <Panel title="Tentativas rejeitadas" icon={History}>
              <ul className="m-0 list-none space-y-1 p-0 font-mono text-[12px]">{h.data.rejected.map((r, i) => <li key={i} className="flex flex-wrap gap-3"><span className="text-fg-tertiary">{dt(r.ts_us)}</span><span className="text-fg-strong">{r.user ?? '?'}</span><span>{r.real}</span><span className="text-drop">{r.reason}</span></li>)}</ul>
            </Panel>
          )}
        </>
      )}
      <Panel title="Log do servidor (ao vivo)" icon={ScrollText} bodyClass="p-0" right={
        <label className="flex h-7 items-center gap-1.5 rounded-md bg-surface-2 px-2 shadow-[inset_0_0_0_1px_var(--border-subtle)]"><Search className="size-3.5 text-fg-tertiary" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="filtrar (usuário, IP…)" className="w-44 bg-transparent text-[11.5px] outline-none" /></label>}>
        {log.isLoading && <Shimmer className="m-3 h-24" />}
        {log.error && <ErrorState error={log.error} what="ler o log do servidor" />}
        {log.data && (log.data.items.length === 0 ? <p className="m-0 p-4 text-[12px] text-fg-tertiary">Nenhuma linha {q ? 'com esse filtro ' : ''}na janela retida do journald (ring limitado do produto).</p> : (
          <ol className="m-0 max-h-[46vh] list-none overflow-auto p-0 font-mono text-[11.5px]">
            {log.data.items.map((e) => (
              <li key={e.cursor} className="grid grid-cols-[150px_minmax(0,1fr)] gap-2 border-b border-subtle px-3 py-0.5">
                <span className="whitespace-nowrap text-fg-tertiary">{new Date(e.ts_us / 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })}</span>
                <span className={cn('break-all', e.priority <= 3 ? 'text-drop' : e.priority === 4 ? 'text-alert' : 'text-fg')}>{e.message}</span>
              </li>
            ))}
          </ol>
        ))}
      </Panel>
    </div>
  );
}
