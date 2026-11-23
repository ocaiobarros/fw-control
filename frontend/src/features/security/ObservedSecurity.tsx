/* Proteção (métricas reais, sem "sob ataque" inventado) e QoS (tc observado por interface; wizard candidato na 2ª aba). */
import { Ban, Gauge, ShieldCheck, ShieldOff } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { useProtection, useQos } from '../../api/observed';
import { ErrorState } from '../../design-system';
import { ago, bytes, num } from '../../lib/format';
import { cn, SemBadge, Shimmer, StatusDot } from '../../ui/primitives';
import { EmptyNote, Kpis, PageShell, Panel, TabBar } from '../../ui/page';

const LegacyQos = lazy(() => import('./QosPage'));
const na = (v: number | null | undefined) => (v == null ? 'N/A' : num(v));

export function ProtectionObservedPage() {
  const q = useProtection();
  const d = q.data;
  const ctSem = !d?.conntrack ? 'unknown' : d.conntrack.pct >= 90 ? 'drop' : d.conntrack.pct >= 80 ? 'alert' : 'allow';
  return (
    <PageShell icon={ShieldCheck} title="Proteção" subtitle="Métricas reais de proteção do plano de dados: conntrack, pacotes inválidos, drops e bloqueios." right={d?.collected_at && <span className="font-mono text-[11px] text-fg-tertiary">coletado {ago(d.collected_at)}</span>}>
      {q.isLoading && <Shimmer className="h-24" />}
      {q.error && <ErrorState error={q.error} what="ler proteção" onRetry={() => void q.refetch()} />}
      {d && (
        <>
          <div className="flex items-start gap-2 rounded-md px-3 py-2 text-[12px]" style={{ background: 'var(--unknown-bg)' }}>
            <ShieldOff className="mt-0.5 size-4 shrink-0 text-unknown" /><span className="text-fg"><b>Classificação de ameaça não habilitada.</b> {d.threat_note}</span>
          </div>
          <Kpis items={[
            { label: 'Conntrack', value: d.conntrack ? `${d.conntrack.pct.toFixed(1)}%` : 'N/A', sem: ctSem, hint: d.conntrack ? `${d.conntrack.count} de ${d.conntrack.max}` : undefined },
            { label: 'Entradas / máx.', value: d.conntrack ? `${num(d.conntrack.count)} / ${num(d.conntrack.max)}` : 'N/A' },
            { label: 'INVALID (acum.)', value: na(d.conntrack_counters.invalid), sem: 'alert', hint: d.counters_note },
            { label: 'Drop conntrack (acum.)', value: na(d.conntrack_counters.drop), sem: d.conntrack_counters.drop ? 'drop' : undefined, hint: d.counters_note },
            { label: 'Insert failed (acum.)', value: na(d.conntrack_counters.insert_failed), hint: d.counters_note },
            { label: 'Early drop (acum.)', value: na(d.conntrack_counters.early_drop), hint: 'tabela cheia descartando entradas antigas' },
          ]} />
          {d.conntrack && (
            <div className="h-2 overflow-hidden rounded-full bg-surface-3"><motion.div className="h-full rounded-full" style={{ background: `var(--${ctSem})` }} initial={{ width: 0 }} animate={{ width: `${Math.min(100, d.conntrack.pct)}%` }} transition={{ type: 'spring', stiffness: 70, damping: 18 }} /></div>
          )}
          <p className="m-0 text-[11.5px] text-fg-tertiary">{d.counters_note}.</p>
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Panel title="Regras de bloqueio mais acionadas" icon={Ban} right={<Link to="/firewall/rules" className="text-[11.5px] text-info">ver regras →</Link>}>
              {d.drop_rules.length === 0 ? <p className="m-0 text-[12px] text-fg-tertiary">Nenhuma regra DROP/REJECT com contador no ruleset.</p> : (
                <ul className="m-0 list-none space-y-1 p-0">
                  {d.drop_rules.map((r, i) => {
                    const max = Math.max(1, ...d.drop_rules.map((x) => x.packets ?? 0));
                    return (
                      <li key={r.id} className="text-[12px]">
                        <div className="flex items-baseline gap-2 font-mono"><span className="text-fg-tertiary">{r.table}/{r.chain} #{r.order}</span><span className="truncate text-fg">{[r.src.join(' '), r.iif.length ? `in ${r.iif.join(' ')}` : '', r.dport.length ? `:${r.dport.join(',')}` : '', r.ct_state.join(' ')].filter(Boolean).join(' · ') || r.comment || 'qualquer'}</span><span className="flex-1" /><span className="text-drop">{num(r.packets)} pkt</span><span className="text-fg-tertiary">{bytes(r.bytes)}</span></div>
                        <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-surface-3"><motion.div className="h-full bg-drop" initial={{ width: 0 }} animate={{ width: `${(100 * (r.packets ?? 0)) / max}%` }} transition={{ delay: i * 0.03 }} /></div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
            <Panel title="fail2ban — IPs banidos" icon={ShieldCheck}>
              {d.fail2ban_bans.length ? <ul className="m-0 list-none space-y-1 p-0 font-mono text-[12px]">{d.fail2ban_bans.map((b) => <li key={b.jail + b.ip} className="flex gap-2"><SemBadge sem="drop">{b.jail}</SemBadge>{b.ip}</li>)}</ul>
                : <p className="m-0 text-[12px] text-fg-secondary">{d.fail2ban_note}</p>}
              <p className="m-0 mt-2 text-[11.5px] text-fg-tertiary">Jails ativos: sshd e login da VPN com Active Directory (5 falhas/10 min = 1 h na porta 1195).</p>
            </Panel>
          </div>
          <Panel title="Erros e descartes por interface (acumulados)" icon={Gauge}>
            <div className="overflow-auto"><div className="min-w-[760px]">
              <div className="grid h-8 grid-cols-[150px_repeat(6,1fr)] items-center gap-2 border-b border-subtle px-2 font-mono text-[10px] uppercase tracking-[0.08em] text-fg-tertiary"><span>Interface</span><span>RX erros</span><span>TX erros</span><span>RX drops</span><span>TX drops</span><span>CRC</span><span>Missed</span></div>
              {d.interfaces.map((i) => (
                <div key={i.interface} className="grid h-8 grid-cols-[150px_repeat(6,1fr)] items-center gap-2 border-b border-subtle px-2 font-mono text-[12px]">
                  <span className="flex items-center gap-2"><StatusDot sem={(i.rx_errors || i.tx_errors) ? 'alert' : 'allow'} />{i.interface}</span>
                  {[i.rx_errors, i.tx_errors, i.rx_dropped, i.tx_dropped, i.rx_crc, i.rx_missed].map((v, k) => <span key={k} className={cn(v ? 'text-alert' : 'text-fg-secondary')}>{na(v)}</span>)}
                </div>
              ))}
            </div></div>
          </Panel>
        </>
      )}
    </PageShell>
  );
}

export function QosObservedPage() {
  const [tab, setTab] = useState<'obs' | 'cand'>('obs');
  const q = useQos();
  return (
    <PageShell icon={Gauge} title="QoS" subtitle="Controle de tráfego (tc) real por interface. Criar política nova é recurso FUTURE (wizard no candidato).">
      <TabBar id="qos" value={tab} onChange={setTab} tabs={[{ id: 'obs', label: 'Observado' }, { id: 'cand', label: 'Candidato (wizard)', candidate: true }]} />
      {tab === 'obs' && q.isLoading && <Shimmer className="h-40" />}
      {tab === 'obs' && q.error && <ErrorState error={q.error} what="ler tc" />}
      {tab === 'obs' && q.data && (
        <div className="space-y-2">
          {q.data.interfaces.map((i, k) => (
            <motion.section key={i.interface} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.04 }} className="rounded-[10px] bg-surface-1 p-3 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[13px] font-semibold text-fg-strong">{i.interface}</span>
                {i.shaping ? <SemBadge sem="inspect">shaping ativo</SemBadge> : <SemBadge sem="unknown">sem política de QoS</SemBadge>}
                <span className="text-[12px] text-fg-tertiary">{i.default_only ? 'Nenhuma política QoS/Traffic Control observada nesta interface (apenas a fila padrão do kernel).' : ''}</span>
              </div>
              <div className="mt-2 grid gap-1">
                {i.qdiscs.map((qd) => (
                  <div key={qd.handle + qd.kind} className="grid grid-cols-[120px_90px_minmax(160px,1fr)_100px_100px_90px_90px] items-center gap-2 font-mono text-[11.5px]">
                    <span className="text-fg">{qd.kind}</span><span className="text-fg-tertiary">{qd.handle}{qd.root ? ' root' : ''}</span>
                    <span className="truncate text-fg-tertiary" title={JSON.stringify(qd.options)}>{Object.entries(qd.options ?? {}).slice(0, 4).map(([a, b]) => `${a}=${String(b)}`).join(' ') || '—'}</span>
                    <span className="text-fg-secondary">{bytes(qd.bytes)}</span><span className="text-fg-secondary">{na(qd.packets)} pkt</span>
                    <span className={cn(qd.drops ? 'text-alert' : 'text-fg-secondary')}>drop {na(qd.drops)}</span><span className="text-fg-tertiary">backlog {na(qd.backlog)}</span>
                  </div>
                ))}
              </div>
              {i.classes !== undefined && (
                <div className="mt-2 flex flex-wrap gap-3 border-t border-subtle pt-2 font-mono text-[11.5px] text-fg-tertiary">
                  <span>classes {i.classes === null ? <span className="text-unknown">UNKNOWN</span> : <span className="text-fg-secondary">{i.classes.length}</span>}</span>
                  <span>filtros {i.filters === null || i.filters === undefined ? <span className="text-unknown">UNKNOWN</span> : <span className="text-fg-secondary">{i.filters.length}</span>}</span>
                  {(i.classes ?? []).slice(0, 8).map((c, n) => <span key={`c${n}`} className="text-fg">{String(c.class ?? '')} {String(c.handle ?? '')}</span>)}
                  {(i.filters ?? []).slice(0, 8).map((f, n) => <span key={`f${n}`} className="text-fg">{String(f.kind ?? f.protocol ?? 'filter')} pref {String(f.pref ?? '?')}</span>)}
                  {(i.errors ?? []).length > 0 && <span className="text-alert">{i.errors!.join('; ')}</span>}
                </div>
              )}
            </motion.section>
          ))}
          {q.data.classes === 'OBSERVED'
            ? <EmptyNote title={`Classes e filtros tc: ${q.data.class_count ?? 0} classes, ${q.data.filter_count ?? 0} filtros`} why={q.data.note} next="Leitura por interface a cada ciclo do coletor (somente show)." />
            : <EmptyNote title={`Classes e filtros tc: ${q.data.classes.replace('_', ' ')}`} why={q.data.note} next="Quando coletados, aparecerão por interface aqui." />}
        </div>
      )}
      {tab === 'cand' && <Suspense fallback={<Shimmer className="h-40" />}><LegacyQos /></Suspense>}
    </PageShell>
  );
}
