/*
 * Dashboard de observabilidade — do macro ao micro.
 *  MACRO  : métricas-chave + condições críticas observadas agora
 *  MESO   : tráfego ao vivo (ECharts) + recursos do appliance
 *  INTERF.: enlaces com estado, taxas e erros reais
 *  MICRO  : top talkers por sessão, eventos agrupados, inspeção por drawer
 * Somente dados reais do host. Sem amostra => N/A / UNKNOWN, nunca 0.
 */
import * as Dialog from '@radix-ui/react-dialog';
import {
  Activity, AlertOctagon, AlertTriangle, ArrowDownLeft, ArrowUpRight, Ban, CheckCircle2, ChevronRight, Cpu, Gauge, Info,
  KeyRound, Network, Radio, ScrollText, X, type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useInterfaces, useObservedVpn, useTop, useTrafficAll, useTrafficHistory } from '../../../api/observed';
import { useHealth, useResources, useTimeline } from '../../../api/system';
import type { ObservedInterface } from '../../../api/types';
import { useAuth } from '../../../auth/AuthContext';
import { useLive } from '../../../components/LiveContext';
import { ago, bits, bytes, num } from '../../../lib/format';
import { EChart, baseOption, cssVar, type EOption } from '../../../ui/EChart';
import { AnimatedNumber, cn, semDot, semOf, semText, SemBadge, Shimmer, StatusDot, Tip, type Sem } from '../../../ui/primitives';
import { eventSeverity, findings, groupEvents, lastDrops, lastValue, trafficSeries, type Finding, type Severity } from './derive';

const ease = [0.22, 1, 0.36, 1] as const;
const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
const rise: Variants = { hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: { duration: 0.32, ease } } };

const SEV_SEM: Record<Severity, Sem> = { critical: 'drop', warning: 'alert', attention: 'alert', info: 'info' };
const SEV_ICON: Record<Severity, LucideIcon> = { critical: AlertOctagon, warning: AlertTriangle, attention: AlertTriangle, info: Info };

export default function Dashboard() {
  const { can } = useAuth();
  const { snapshot, history, stream } = useLive();
  const health = useHealth();
  const res = useResources(can('system.read'));
  const top = useTop('src');
  const acct = top.data?.accounting ?? null;

  const found = useMemo(
    () => findings({ health: health.data, resources: res.data, accounting: acct, stream }),
    [health.data, res.data, acct, stream],
  );

  return (
    <div className="mx-auto max-w-[1680px] space-y-3 px-4 pb-24 pt-4">
      <PageTitle stream={stream} ts={snapshot?.ts ?? null} />
      <motion.section variants={stagger} initial="hidden" animate="show" className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_400px]" aria-label="Visão macro">
        <HeroMetrics />
        <Findings items={found} loading={health.isLoading} />
      </motion.section>
      <motion.section variants={stagger} initial="hidden" animate="show" className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_400px]" aria-label="Tráfego e recursos">
        <LiveTraffic history={history} />
        <ApplianceResources />
      </motion.section>
      <InterfacesStrip />
      <motion.section variants={stagger} initial="hidden" animate="show" className="grid gap-3 lg:grid-cols-3" aria-label="Visão micro">
        <TopTalkers by="src" title="Top origens" />
        <TopTalkers by="dst" title="Top destinos" />
        <RecentEvents />
      </motion.section>
    </div>
  );
}

/* ------------------------------------------------------------------ moldura */
function PageTitle({ stream, ts }: { stream: string; ts: string | null }) {
  const live = stream === 'LIVE';
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <Activity className="size-[18px]" />
        </span>
        <div>
          <h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">Observabilidade</h1>
          <p className="m-0 text-[12.5px] text-fg-secondary">Estado real do firewall, do macro ao micro — somente leitura, dados do host.</p>
        </div>
      </div>
      <div className="flex items-center gap-2 font-mono text-[11px] text-fg-tertiary">
        <span className={cn('flex items-center gap-1.5 rounded-md px-2 py-1', live ? 'text-allow' : 'text-alert')} style={{ background: live ? 'var(--allow-bg)' : 'var(--alert-bg)' }}>
          <StatusDot sem={live ? 'allow' : 'alert'} live /> {live ? 'LIVE' : stream}
        </span>
        <span>amostra {ts ? ago(ts) : 'N/A'}</span>
      </div>
    </header>
  );
}

function Panel({ title, icon: Icon, right, children, className, bodyClass }: {
  title: string; icon: LucideIcon; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string;
}) {
  return (
    <motion.section variants={rise} className={cn('min-w-0 rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]', className)}>
      <header className="flex min-h-9 flex-wrap items-center gap-2 border-b border-subtle px-3 py-1">
        <Icon className="size-3.5 text-fg-tertiary" />
        <h2 className="m-0 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-secondary">{title}</h2>
        <span className="flex-1" />
        {right}
      </header>
      <div className={cn('p-3', bodyClass)}>{children}</div>
    </motion.section>
  );
}

/* ------------------------------------------------------------------ MACRO: métricas-chave */
function HeroMetrics() {
  const { history, snapshot } = useLive();
  const res = useResources();
  const vpn = useObservedVpn();
  const liveSeries = useMemo(() => trafficSeries(history, null, 5 * 60_000), [history]);
  const all = useTrafficAll(1);
  // enquanto o stream ao vivo não tem 2 amostras, usa a última hora do histórico (dado real, rotulado no hint)
  const histSeries = useMemo(() => {
    const ifs = Object.values(all.data?.interfaces ?? {});
    if (!ifs.length) return [];
    return ifs[0].points.map((p, k) => {
      const vals = ifs.map((x) => x.points[k]).filter((q) => q && q.rx != null);
      return { t: p.t, rx: vals.length ? vals.reduce((a, q) => a + (q.rx ?? 0), 0) : null, tx: vals.length ? vals.reduce((a, q) => a + (q.tx ?? 0), 0) : null };
    });
  }, [all.data]);
  const fromHist = liveSeries.filter((p) => p.rx != null).length < 2 && histSeries.length > 0;
  const series = fromHist ? histSeries : liveSeries;
  const rx = lastValue(series, (p) => p.rx);
  const tx = lastValue(series, (p) => p.tx);
  const ctCount = snapshot?.conntrack?.count ?? res.data?.conntrack?.count ?? null;
  const ctMax = res.data?.conntrack?.max ?? null;
  const ctPct = ctCount != null && ctMax ? (100 * ctCount) / ctMax : null;
  const drops = lastDrops(history);
  const vpnN = vpn.data ? vpn.data.openvpn.clients.length : null;
  const ctHist = history.map((s) => s.conntrack?.count ?? null);

  const tiles: { label: string; icon: LucideIcon; value: number | null; fmt: (n: number) => string; sem: Sem; spark?: (number | null)[]; hint: string; href?: string; bar?: number | null }[] = [
    { label: 'Tráfego IN', icon: ArrowDownLeft, value: rx, fmt: (n) => bits(n), sem: 'allow', spark: series.map((p) => p.rx), hint: fromHist ? 'Soma RX (exceto lo): média do último minuto do histórico, até o ao vivo conectar.' : 'Soma RX de todas as interfaces (exceto lo), última amostra ao vivo.' },
    { label: 'Tráfego OUT', icon: ArrowUpRight, value: tx, fmt: (n) => bits(n), sem: 'info', spark: series.map((p) => p.tx), hint: fromHist ? 'Soma TX (exceto lo): média do último minuto do histórico, até o ao vivo conectar.' : 'Soma TX de todas as interfaces (exceto lo), última amostra ao vivo.' },
    { label: 'Sessões ativas', icon: Network, value: ctCount, fmt: (n) => num(Math.round(n)), sem: 'inspect', spark: ctHist, hint: 'Entradas na tabela conntrack (nf_conntrack_count).', href: '/sessoes' },
    { label: 'Conntrack', icon: Gauge, value: ctPct, fmt: (n) => `${n.toFixed(1)}%`, sem: ctPct == null ? 'unknown' : ctPct >= 90 ? 'drop' : ctPct >= 80 ? 'alert' : 'allow', bar: ctPct, hint: `Uso da tabela: ${ctCount ?? 'N/A'} de ${ctMax ?? 'N/A'}.`, href: '/protecao' },
    { label: 'Drops (amostra)', icon: Ban, value: drops, fmt: (n) => num(Math.round(n)), sem: drops ? 'drop' : 'allow', hint: 'Pacotes descartados pelas interfaces (rx+tx) entre as duas últimas amostras.', href: '/rede/interfaces' },
    { label: 'Sessões VPN', icon: KeyRound, value: vpnN, fmt: (n) => num(Math.round(n)), sem: 'inspect', hint: 'Clientes OpenVPN conectados (status do servidor).', href: '/vpn' },
  ];
  return (
    <motion.div variants={stagger} className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] bg-[var(--border-subtle)] shadow-[inset_0_0_0_1px_var(--border-subtle)] sm:grid-cols-3 2xl:grid-cols-6">
      {tiles.map((t) => {
        const body = (
          <motion.div variants={rise} className="group relative h-full bg-surface-1 p-3 transition-colors duration-[var(--dur-micro)] hover:bg-surface-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.07em] text-fg-tertiary">
              <t.icon className={cn('size-3.5', semText(t.sem))} />
              {t.label}
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <AnimatedNumber value={t.value} format={t.fmt} className="text-[length:var(--fs-metric)] font-semibold leading-none tracking-tight text-fg-strong" />
            </div>
            <div className="mt-2 h-6">
              {t.bar != null ? (
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <motion.div className={cn('h-full rounded-full', t.sem === 'drop' ? 'bg-drop' : t.sem === 'alert' ? 'bg-alert' : 'bg-allow')}
                    initial={{ width: 0 }} animate={{ width: `${Math.min(100, t.bar)}%` }} transition={{ type: 'spring', stiffness: 80, damping: 18 }} />
                </div>
              ) : t.spark ? (
                <Sparkline values={t.spark} sem={t.sem} />
              ) : null}
            </div>
            {t.href && <ChevronRight className="absolute right-2 top-3 size-3.5 text-fg-tertiary opacity-0 transition-opacity group-hover:opacity-100" />}
          </motion.div>
        );
        return (
          <Tip key={t.label} content={t.hint}>
            {t.href ? <Link to={t.href} className="block no-underline" aria-label={`${t.label}: abrir detalhe`}>{body}</Link> : <div>{body}</div>}
          </Tip>
        );
      })}
    </motion.div>
  );
}

/** Sparkline só com histórico real (≥ 2 pontos). Gaps (null) quebram a linha. */
export function Sparkline({ values, sem, height = 24 }: { values: (number | null)[]; sem: Sem; height?: number }) {
  const reduce = useReducedMotion();
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v != null);
  if (pts.length < 2) return <span className="font-mono text-[10px] text-fg-tertiary">sem histórico ainda</span>;
  const max = Math.max(...pts.map((p) => p.v), 1);
  const min = Math.min(...pts.map((p) => p.v));
  const W = 120;
  const n = Math.max(values.length - 1, 1);
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${((p.i / n) * W).toFixed(1)},${(height - 2 - ((p.v - min) / Math.max(max - min, 1)) * (height - 4)).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="h-6 w-full" aria-hidden>
      <motion.path d={d} fill="none" stroke={`var(--${sem})`} strokeWidth={1.4} vectorEffect="non-scaling-stroke"
        initial={reduce ? false : { pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.8, ease }} />
    </svg>
  );
}

/* ------------------------------------------------------------------ MACRO: condições críticas */
function Findings({ items, loading }: { items: Finding[]; loading: boolean }) {
  const nav = useNavigate();
  const crit = items.filter((i) => i.severity === 'critical').length;
  return (
    <Panel
      title="Atenção agora"
      icon={AlertTriangle}
      bodyClass="p-1.5"
      right={
        <AnimatePresence mode="popLayout">
          <motion.span key={items.length} initial={{ scale: 1.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="font-mono text-[11px] text-fg-tertiary">
            {crit ? <span className="text-drop">{crit} crítico(s) · </span> : null}{items.length} condição(ões)
          </motion.span>
        </AnimatePresence>
      }
    >
      {loading ? (
        <div className="space-y-1.5 p-1.5">{[0, 1, 2].map((i) => <Shimmer key={i} className="h-9" />)}</div>
      ) : items.length === 0 ? (
        <div className="flex items-center gap-3 p-3">
          <CheckCircle2 className="size-5 text-allow" />
          <div>
            <div className="text-[13px] font-medium text-fg-strong">Nenhuma condição de atenção observada</div>
            <div className="text-[12px] text-fg-secondary">Todas as checagens das 4 dimensões passaram na última avaliação.</div>
          </div>
        </div>
      ) : (
        <ul className="max-h-[232px] space-y-1 overflow-y-auto">
          <AnimatePresence initial={false}>
            {items.map((f, i) => {
              const Icon = SEV_ICON[f.severity];
              const sem = SEV_SEM[f.severity];
              return (
                <motion.li key={f.id} layout initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0, transition: { delay: i * 0.04, duration: 0.24, ease } }} exit={{ opacity: 0, x: -16 }}>
                  <button
                    type="button"
                    onClick={() => f.href && nav(f.href)}
                    className="group flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[var(--hover)]"
                    style={{ boxShadow: `inset 2px 0 0 var(--${sem})` }}
                  >
                    <Icon className={cn('mt-0.5 size-4 shrink-0', semText(sem))} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-fg-strong">{f.title}</span>
                      <span className="block truncate font-mono text-[11px] text-fg-tertiary" title={f.detail ?? ''}>{f.scope}{f.detail ? ` · ${f.detail}` : ''}</span>
                    </span>
                    <SemBadge sem={sem}>{f.severity}</SemBadge>
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ MESO: tráfego ao vivo */
const WINDOWS = [
  { id: '1m', ms: 60_000, label: '1m', hours: 0 },
  { id: '5m', ms: 5 * 60_000, label: '5m', hours: 0 },
  { id: '1h', ms: 3_600_000, label: '1h', hours: 1 },
  { id: '6h', ms: 6 * 3_600_000, label: '6h', hours: 6 },
  { id: '24h', ms: 24 * 3_600_000, label: '24h', hours: 24 },
  { id: '7d', ms: 7 * 24 * 3_600_000, label: '7d', hours: 168 },
] as const;

function LiveTraffic({ history }: { history: ReturnType<typeof useLive>['history'] }) {
  const [win, setWin] = useState<(typeof WINDOWS)[number]['id']>('1h');   // abre com histórico (nunca vazio); 1m/5m = ao vivo
  const [iface, setIface] = useState<string | null>(null);
  const ifaces = useMemo(() => {
    const last = [...history].reverse().find((s) => s.rates);
    return last?.rates ? Object.keys(last.rates).filter((n) => n !== 'lo').sort() : [];
  }, [history]);
  const w = WINDOWS.find((x) => x.id === win)!;
  const ms = w.ms;
  const hist = useTrafficHistory(w.hours || 1, iface, w.hours > 0);
  const livePts = useMemo(() => trafficSeries(history, iface, ms), [history, iface, ms]);
  const histPts = w.hours > 0 ? hist.data?.points ?? [] : [];
  const pts = w.hours > 0 ? histPts : livePts;
  const option = useMemo<EOption>(() => {
    const b = baseOption() as Record<string, unknown>;
    const rx = cssVar('--chart-rx');
    const tx = cssVar('--chart-tx');
    const area = (c: string) => ({ type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `${c}55` }, { offset: 1, color: `${c}00` }] });
    return {
      ...b,
      legend: { show: false },
      tooltip: { ...(b.tooltip as object), valueFormatter: (v: number | null) => (v == null ? 'N/A' : bits(v)) },
      xAxis: { ...(b.xAxis as object), type: 'time' },
      yAxis: { ...(b.yAxis as object), type: 'value', axisLabel: { ...((b.yAxis as { axisLabel: object }).axisLabel), formatter: (v: number) => bits(v) } },
      dataZoom: [{ type: 'inside', throttle: 50 }],
      series: [
        { name: 'RX', type: 'line', showSymbol: false, smooth: 0.25, connectNulls: false, sampling: 'lttb', lineStyle: { width: 1.6, color: rx }, itemStyle: { color: rx }, areaStyle: { color: area(rx) }, data: pts.map((p) => [p.t, p.rx]) },
        { name: 'TX', type: 'line', showSymbol: false, smooth: 0.25, connectNulls: false, sampling: 'lttb', lineStyle: { width: 1.4, color: tx }, itemStyle: { color: tx }, areaStyle: { color: area(tx) }, data: pts.map((p) => [p.t, p.tx]) },
        ...(histPts.length ? [
          { name: 'RX pico', type: 'line', showSymbol: false, connectNulls: false, lineStyle: { width: 1, type: 'dashed', color: rx, opacity: 0.55 }, itemStyle: { color: rx }, data: histPts.map((p) => [p.t, p.rx_peak]) },
          { name: 'TX pico', type: 'line', showSymbol: false, connectNulls: false, lineStyle: { width: 1, type: 'dashed', color: tx, opacity: 0.55 }, itemStyle: { color: tx }, data: histPts.map((p) => [p.t, p.tx_peak]) },
        ] : []),
      ],
    };
  }, [pts, histPts]);
  const has = pts.some((p) => p.rx != null || p.tx != null);
  return (
    <Panel
      title={w.hours ? `Tráfego — últimas ${w.label}` : 'Tráfego ao vivo'}
      icon={Radio}
      right={
        <div className="flex items-center gap-2">
          <select
            aria-label="Interface"
            value={iface ?? ''}
            onChange={(e) => setIface(e.target.value || null)}
            className="h-6 rounded-md border-0 bg-surface-2 px-1.5 font-mono text-[11px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]"
          >
            <option value="">todas</option>
            {ifaces.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <div className="relative flex rounded-md bg-surface-2 p-0.5 shadow-[inset_0_0_0_1px_var(--border-subtle)]" role="tablist" aria-label="Janela">
            {WINDOWS.map((w) => (
              <button key={w.id} role="tab" aria-selected={win === w.id} type="button" onClick={() => setWin(w.id)} className="relative z-10 h-5 rounded px-2 font-mono text-[10.5px] text-fg-secondary aria-selected:text-fg-strong">
                {win === w.id && <motion.span layoutId="win" className="absolute inset-0 -z-10 rounded bg-surface-3" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
                {w.label}
              </button>
            ))}
          </div>
          <span className="flex items-center gap-2 font-mono text-[10.5px]">
            <span className="flex items-center gap-1 text-allow"><i className="h-0.5 w-3 bg-allow" />RX</span>
            <span className="flex items-center gap-1 text-info"><i className="h-0.5 w-3 bg-info" />TX</span>
          </span>
        </div>
      }
    >
      {w.hours > 0 && hist.data && <p className="m-0 mb-1 font-mono text-[10.5px] text-fg-tertiary">média por {hist.data.bucket_s >= 3600 ? `${hist.data.bucket_s / 3600} h` : `${hist.data.bucket_s / 60} min`} (linha cheia) · pico no intervalo (tracejada) · lacunas = sem coleta{!iface ? ' · todas = soma das interfaces' : ''}</p>}
      {has ? (
        <EChart option={option} height={236} ariaLabel={`Tráfego RX/TX ${iface ?? 'todas as interfaces'}, janela ${win}`} />
      ) : (
        w.hours > 0 && hist.isLoading ? <Shimmer className="h-[236px]" /> :
        <EmptyHint icon={Radio} title={w.hours ? 'Sem amostras no histórico desta janela' : 'Aguardando amostras ao vivo'} why={w.hours ? `O histórico guarda ${hist.data?.retention_days ?? 7} dias; a amostra mais antiga é de ${hist.data?.oldest_sample ? new Date(hist.data.oldest_sample).toLocaleString('pt-BR') : 'N/A'}.` : 'O gráfico usa apenas taxas medidas pelo coletor; nenhuma amostra chegou nesta janela.'} next="Verifique a dimensão Observability na faixa de saúde." />
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ MESO: recursos do appliance */
function ApplianceResources() {
  const r = useResources();
  const d = r.data;
  const memUsed = d?.mem.total != null && d.mem.available != null ? 100 * (1 - d.mem.available / d.mem.total) : null;
  const diskUsed = d ? 100 * (1 - d.disk.free / d.disk.total) : null;
  const load1 = d?.load?.[0] ?? null;
  const loadPct = load1 != null && d?.cpus ? (100 * load1) / d.cpus : null;
  const rows: { label: string; v: number | null; detail: string; warn: number; crit: number }[] = [
    { label: 'CPU (load 1m / núcleos)', v: loadPct, detail: load1 != null ? `${load1.toFixed(2)} / ${d?.cpus ?? 'N/A'}` : 'N/A', warn: 70, crit: 90 },
    { label: 'Memória em uso', v: memUsed, detail: d?.mem.available != null ? `${bytes(d.mem.available)} livres` : 'N/A', warn: 80, crit: 92 },
    { label: 'Disco (state)', v: diskUsed, detail: d ? `${bytes(d.disk.free)} livres · reserva ${d.disk.within_reserve ? 'ok' : 'atingida'}` : 'N/A', warn: 80, crit: 85 },
  ];
  return (
    <Panel title="Appliance" icon={Cpu} right={<Link to="/sistema" className="font-mono text-[11px] text-fg-tertiary no-underline hover:text-fg">sistema →</Link>}>
      {r.isLoading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Shimmer key={i} className="h-8" />)}</div>
      ) : (
        <ul className="space-y-3">
          {rows.map((x, i) => {
            const sem: Sem = x.v == null ? 'unknown' : x.v >= x.crit ? 'drop' : x.v >= x.warn ? 'alert' : 'allow';
            return (
              <li key={x.label}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-[12px]">
                  <span className="text-fg-secondary">{x.label}</span>
                  <AnimatedNumber value={x.v} format={(n) => `${n.toFixed(0)}%`} className={cn('text-[13px] font-semibold', semText(sem))} />
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <motion.div className={cn('h-full rounded-full', semDot(sem))} initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, x.v ?? 0)}%` }} transition={{ type: 'spring', stiffness: 70, damping: 18, delay: i * 0.06 }} />
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-fg-tertiary">{x.detail}</div>
              </li>
            );
          })}
          <li className="flex flex-wrap gap-1.5 pt-1">
            {Object.entries(d?.breakers ?? {}).map(([k, v]) => (
              <Tip key={k} content={v === 'SHED' ? 'Desligado para preservar a reserva de disco.' : 'Ativo.'}>
                <span><SemBadge sem={v === 'ON' ? 'allow' : 'alert'}>{k.replace('_', ' ')} {v}</SemBadge></span>
              </Tip>
            ))}
          </li>
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ INTERFACES */
function InterfacesStrip() {
  const q = useInterfaces();
  const { history } = useLive();
  const [sel, setSel] = useState<ObservedInterface | null>(null);
  const items = useMemo(() => (q.data?.items ?? []).filter((i) => i.name !== 'lo').sort((a, b) => a.name.localeCompare(b.name)), [q.data]);
  return (
    <motion.section variants={stagger} initial="hidden" animate="show" aria-label="Interfaces">
      <div className="mb-2 flex items-center gap-2 px-0.5">
        <Network className="size-3.5 text-fg-tertiary" />
        <h2 className="m-0 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-secondary">Interfaces</h2>
        <span className="font-mono text-[11px] text-fg-tertiary">{items.length || ''}</span>
        <span className="flex-1" />
        <Link to="/rede/interfaces" className="font-mono text-[11px] text-fg-tertiary no-underline hover:text-fg">todas →</Link>
      </div>
      {q.isLoading ? (
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">{[0, 1, 2, 3].map((i) => <Shimmer key={i} className="h-[118px]" />)}</div>
      ) : (
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
          {items.map((i) => <IfaceCard key={i.name} i={i} history={history} onOpen={() => setSel(i)} />)}
        </div>
      )}
      <IfaceDrawer i={sel} onClose={() => setSel(null)} history={history} />
    </motion.section>
  );
}

export function ifaceState(i: ObservedInterface): { label: string; sem: Sem; why: string } {
  const up = i.flags.includes('UP');
  const carrier = i.flags.includes('LOWER_UP');
  if (up && carrier) return { label: 'UP', sem: 'allow', why: 'Administrativamente UP com carrier.' };
  if (up && i.flags.includes('NO-CARRIER')) return { label: 'NO CARRIER', sem: 'drop', why: 'Administrativamente UP, mas sem carrier (cabo/porta/peer).' };
  if (!up) return { label: 'ADMIN DOWN', sem: 'unknown', why: 'Interface desativada administrativamente.' };
  return { label: i.state ?? 'UNKNOWN', sem: semOf(i.state), why: `operstate=${i.state ?? 'UNKNOWN'}` };
}

function IfaceCard({ i, history, onOpen }: { i: ObservedInterface; history: ReturnType<typeof useLive>['history']; onOpen: () => void }) {
  const st = ifaceState(i);
  const all = useTrafficAll(1);
  const liveS = history.map((s) => s.rates?.[i.name]?.rx_bps ?? null);
  const histS = all.data?.interfaces[i.name]?.points.map((p) => p.rx) ?? [];
  const rxS = liveS.filter((v) => v != null).length >= 2 ? liveS : histS;
  const lastHist = [...(all.data?.interfaces[i.name]?.points ?? [])].reverse().find((p) => p.rx != null);
  const rxNow = i.rx_bps ?? lastHist?.rx ?? null;
  const txNow = i.tx_bps ?? lastHist?.tx ?? null;
  const errs = (i.rx_errors ?? 0) + (i.tx_errors ?? 0);
  const drops = (i.rx_dropped ?? 0) + (i.tx_dropped ?? 0);
  const errKnown = i.rx_errors != null || i.tx_errors != null;
  return (
    <motion.button
      type="button"
      variants={rise}
      onClick={onOpen}
      whileHover={{ y: -2 }}
      transition={{ duration: 0.15 }}
      className="group min-w-0 rounded-[10px] bg-surface-1 p-3 text-left shadow-[inset_0_0_0_1px_var(--border-subtle)] transition-shadow hover:shadow-[inset_0_0_0_1px_var(--border-strong)]"
      style={{ boxShadow: st.sem === 'drop' ? 'inset 0 0 0 1px var(--drop-line)' : undefined }}
      aria-label={`Interface ${i.name}: ${st.label}. Abrir detalhe`}
    >
      <div className="flex items-center gap-2">
        <StatusDot sem={st.sem} live={st.sem === 'drop'} />
        <span className="truncate font-mono text-[13px] font-semibold text-fg-strong">{i.name}</span>
        {i.kind && <span className="rounded bg-surface-3 px-1 font-mono text-[10px] text-fg-secondary">{i.kind}{i.vlan_id != null ? ` ${i.vlan_id}` : ''}</span>}
        <span className="flex-1" />
        <Tip content={st.why}><span><SemBadge sem={st.sem}>{st.label}</SemBadge></span></Tip>
      </div>
      <div className="mt-1 truncate font-mono text-[11px] text-fg-secondary" title={[...i.ipv4, ...i.ipv6].join('  ')}>
        {i.ipv4[0] ?? i.ipv6[0] ?? <span className="text-fg-tertiary">sem endereço</span>}
        {i.ipv4.length + i.ipv6.length > 1 && <span className="text-fg-tertiary"> +{i.ipv4.length + i.ipv6.length - 1}</span>}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <div className="font-mono text-[10px] uppercase text-fg-tertiary">rx</div>
          <AnimatedNumber value={rxNow} format={(n) => bits(n)} className="text-[13px] font-medium text-allow" />
        </div>
        <div>
          <div className="font-mono text-[10px] uppercase text-fg-tertiary">tx</div>
          <AnimatedNumber value={txNow} format={(n) => bits(n)} className="text-[13px] font-medium text-info" />
        </div>
      </div>
      <div className="mt-1.5 h-6"><Sparkline values={rxS} sem="allow" /></div>
      <div className="mt-1 flex items-center gap-3 font-mono text-[10.5px] text-fg-tertiary">
        <span>mtu {i.mtu ?? 'N/A'}</span>
        <span className={cn(errKnown && errs > 0 && 'text-alert')}>err {errKnown ? num(errs) : 'N/A'}</span>
        <span className={cn(drops > 0 && 'text-alert')}>drop {i.rx_dropped == null && i.tx_dropped == null ? 'N/A' : num(drops)}</span>
        {i.speed_mbps != null && <span>{i.speed_mbps} Mb/s</span>}
      </div>
    </motion.button>
  );
}

export function IfaceDrawer({ i, onClose, history }: { i: ObservedInterface | null; onClose: () => void; history: ReturnType<typeof useLive>['history'] }) {
  const pts = useMemo(() => (i ? trafficSeries(history, i.name, 5 * 60_000) : []), [history, i]);
  const option = useMemo<EOption>(() => {
    const b = baseOption() as Record<string, unknown>;
    return {
      ...b,
      tooltip: { ...(b.tooltip as object), valueFormatter: (v: number | null) => (v == null ? 'N/A' : bits(v)) },
      xAxis: { ...(b.xAxis as object), type: 'time' },
      yAxis: { ...(b.yAxis as object), type: 'value', axisLabel: { ...((b.yAxis as { axisLabel: object }).axisLabel), formatter: (v: number) => bits(v) } },
      series: [
        { name: 'RX', type: 'line', showSymbol: false, smooth: 0.2, lineStyle: { width: 1.5, color: cssVar('--chart-rx') }, itemStyle: { color: cssVar('--chart-rx') }, data: pts.map((p) => [p.t, p.rx]) },
        { name: 'TX', type: 'line', showSymbol: false, smooth: 0.2, lineStyle: { width: 1.5, color: cssVar('--chart-tx') }, itemStyle: { color: cssVar('--chart-tx') }, data: pts.map((p) => [p.t, p.tx]) },
      ],
    };
  }, [pts]);
  const st = i ? ifaceState(i) : null;
  return (
    <Dialog.Root open={!!i} onOpenChange={(o) => !o && onClose()}>
      <AnimatePresence>
        {i && st && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-[60] bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />
            </Dialog.Overlay>
            <Dialog.Content asChild forceMount aria-describedby={undefined}>
              <motion.aside
                className="fixed inset-y-0 right-0 z-[61] flex w-[min(520px,100vw)] flex-col border-l border-strong bg-surface-1 shadow-[var(--shadow-float)] outline-none"
                initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ duration: 0.22, ease }}
              >
                <header className="flex h-12 items-center gap-2 border-b border-subtle px-4">
                  <StatusDot sem={st.sem} live={st.sem === 'drop'} />
                  <Dialog.Title className="m-0 font-mono text-[14px] font-semibold text-fg-strong">{i.name}</Dialog.Title>
                  <SemBadge sem={st.sem}>{st.label}</SemBadge>
                  <span className="flex-1" />
                  <Dialog.Close className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)] hover:text-fg" aria-label="Fechar"><X className="size-4" /></Dialog.Close>
                </header>
                <div className="flex-1 space-y-4 overflow-y-auto p-4">
                  <p className="m-0 text-[12.5px] text-fg-secondary">{st.why}</p>
                  <div className="rounded-lg bg-sunken p-2 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
                    {pts.some((p) => p.rx != null) ? <EChart option={option} height={180} ariaLabel={`Tráfego de ${i.name}`} /> : <p className="m-2 text-[12px] text-fg-tertiary">Sem amostras ao vivo desta interface nesta sessão.</p>}
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
                    {([
                      ['Tipo', i.kind ?? 'físico/UNKNOWN'], ['Pai', i.parent ?? '—'], ['VLAN', i.vlan_id ?? '—'], ['MTU', i.mtu ?? 'N/A'],
                      ['MAC', i.mac ?? 'N/A'], ['Velocidade', i.speed_mbps != null ? `${i.speed_mbps} Mb/s` : 'N/A'],
                      ['RX total', bytes(i.rx_bytes)], ['TX total', bytes(i.tx_bytes)],
                      ['RX pps', i.rx_pps != null ? num(i.rx_pps) : 'N/A'], ['TX pps', i.tx_pps != null ? num(i.tx_pps) : 'N/A'],
                      ['Erros rx/tx', `${i.rx_errors ?? 'N/A'} / ${i.tx_errors ?? 'N/A'}`], ['Drops rx/tx', `${i.rx_dropped ?? 'N/A'} / ${i.tx_dropped ?? 'N/A'}`],
                    ] as [string, ReactNode][]).map(([k, v]) => (
                      <div key={k} className="min-w-0">
                        <dt className="font-mono text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</dt>
                        <dd className="m-0 truncate font-mono text-fg-strong">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <div>
                    <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-fg-tertiary">Endereços</div>
                    <ul className="m-0 list-none space-y-0.5 p-0 font-mono text-[12px] text-fg">
                      {[...i.ipv4, ...i.ipv6].map((a) => <li key={a}>{a}</li>)}
                      {!i.ipv4.length && !i.ipv6.length && <li className="text-fg-tertiary">Nenhum endereço configurado nesta interface.</li>}
                    </ul>
                  </div>
                  <div className="flex flex-wrap gap-1">{i.flags.map((f) => <span key={f} className="rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[10px] text-fg-secondary">{f}</span>)}</div>
                </div>
              </motion.aside>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/* ------------------------------------------------------------------ MICRO: top talkers (por sessões) */
function TopTalkers({ by, title }: { by: 'src' | 'dst'; title: string }) {
  const q = useTop(by);
  const d = q.data;
  const items = d?.items.slice(0, 8) ?? [];
  const max = Math.max(1, ...items.map((i) => i.sessions));
  return (
    <Panel
      title={title}
      icon={Activity}
      right={d && !d.accounting.bytes_available ? (
        <Tip content={d.warning ?? 'Bytes indisponíveis'}><span><SemBadge sem="unknown">bytes N/A</SemBadge></span></Tip>
      ) : undefined}
    >
      {q.isLoading ? (
        <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Shimmer key={i} className="h-5" />)}</div>
      ) : items.length === 0 ? (
        <EmptyHint icon={Activity} title="Nenhuma sessão na amostra" why="A última amostra de conntrack não trouxe fluxos." next="Abra Sessões para ver a coleta mais recente." />
      ) : (
        <ul className="m-0 list-none space-y-1.5 p-0">
          {items.map((r, k) => (
            <li key={r.key}>
              <Link to={`/sessoes?q=${encodeURIComponent(r.key)}`} className="group block no-underline">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-mono text-[12px] text-fg group-hover:text-fg-strong">{r.key}</span>
                  <span className="font-mono text-[11px] text-fg-secondary">{num(r.sessions)} <span className="text-fg-tertiary">sess.</span></span>
                </div>
                <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-surface-3">
                  <motion.div className="h-full rounded-full bg-inspect" initial={{ width: 0 }} animate={{ width: `${(100 * r.sessions) / max}%` }}
                    transition={{ type: 'spring', stiffness: 90, damping: 20, delay: k * 0.04 }} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ MICRO: eventos operacionais */
function RecentEvents() {
  const { can } = useAuth();
  const tl = useTimeline(200, can('audit.read'));
  const groups = useMemo(() => groupEvents(tl.data?.items ?? [], 10), [tl.data]);
  return (
    <Panel title="Eventos recentes" icon={ScrollText} right={<Link to="/forense" className="font-mono text-[11px] text-fg-tertiary no-underline hover:text-fg">forense →</Link>} bodyClass="p-1.5">
      {!can('audit.read') ? (
        <EmptyHint icon={ScrollText} title="Sem permissão" why="Seu papel não inclui audit.read." next="Peça acesso a um administrador." />
      ) : tl.isLoading ? (
        <div className="space-y-1.5 p-1.5">{[0, 1, 2, 3].map((i) => <Shimmer key={i} className="h-9" />)}</div>
      ) : groups.length === 0 ? (
        <EmptyHint icon={ScrollText} title="Nenhum evento operacional" why="A timeline forense não registrou eventos recentes." next="Eventos de drift, erros do coletor e ações auditadas aparecerão aqui." />
      ) : (
        <ul className="m-0 max-h-[260px] list-none space-y-0.5 overflow-y-auto p-0">
          <AnimatePresence initial={false}>
            {groups.map((g) => {
              const sem = SEV_SEM[eventSeverity(g.kind)];
              return (
                <motion.li key={g.key} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2, ease }}
                  className="flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-[var(--hover)]">
                  <StatusDot sem={sem} className="mt-1.5" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className={cn('truncate font-mono text-[11.5px] font-semibold', semText(sem))}>{g.kind}</span>
                      {g.count > 1 && <span className="rounded bg-surface-3 px-1 font-mono text-[10px] text-fg-secondary" title={`primeiro ${g.first} · último ${g.last}`}>×{g.count}</span>}
                    </div>
                    <div className="truncate text-[12px] text-fg-secondary" title={g.summary}>{g.summary}</div>
                  </div>
                  <span className="shrink-0 font-mono text-[10.5px] text-fg-tertiary">{ago(g.last)}</span>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ estado vazio (motivo + próximo passo) */
function EmptyHint({ icon: Icon, title, why, next }: { icon: LucideIcon; title: string; why: string; next: string }) {
  return (
    <div className="flex items-start gap-3 px-2 py-4">
      <Icon className="mt-0.5 size-5 text-fg-tertiary" />
      <div>
        <div className="text-[13px] font-medium text-fg-strong">{title}</div>
        <div className="text-[12px] text-fg-secondary">{why}</div>
        <div className="mt-0.5 text-[12px] text-fg-tertiary">{next}</div>
      </div>
    </div>
  );
}
