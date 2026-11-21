import type { ReactNode } from 'react';
import type { ObservedInterface, RankingItem, WanLink, FirewallPolicy, TimelineItem } from '../api/types';
import { Badge, Card, Gauge, StatusBadge, Tooltip } from '../design-system';
import { ago, bits, ms, num, pct, raw } from '../lib/format';
import { t } from '../i18n';

export function InterfaceCard({ i, zone }: { i: ObservedInterface; zone?: string | null }) {
  const errs = (i.rx_errors ?? 0) + (i.tx_errors ?? 0);
  const drops = (i.rx_dropped ?? 0) + (i.tx_dropped ?? 0);
  return (
    <Card title={<span className="mono">{i.name}</span>} actions={<StatusBadge status={i.state === 'UP' || i.state === 'UNKNOWN' ? 'UP' : i.state ?? 'UNKNOWN'} label={i.state ?? 'UNKNOWN'} />}>
      <div className="small col" style={{ gap: 4 }}>
        <div>Tipo: {i.kind ?? '—'}{i.vlan_id ? ` · VLAN ${i.vlan_id}` : ''} · Zona: {zone ?? '—'}</div>
        <div>MTU {num(i.mtu)} · MAC <span className="mono">{i.mac ?? '—'}</span></div>
        <div className="mono">{[...i.ipv4, ...i.ipv6].join(' · ') || 'sem endereço'}</div>
        <div className="row">
          <Tooltip text={raw(i.rx_bps, 'bit/s')}><span>RX {bits(i.rx_bps)}</span></Tooltip>
          <Tooltip text={raw(i.tx_bps, 'bit/s')}><span>TX {bits(i.tx_bps)}</span></Tooltip>
        </div>
        <div className="row">
          <Badge tone={errs ? 'warn' : 'neutral'}>erros {i.rx_errors === null ? t.noData : num(errs)}</Badge>
          <Badge tone={drops ? 'warn' : 'neutral'}>drops {i.rx_dropped === null ? t.noData : num(drops)}</Badge>
        </div>
      </div>
    </Card>
  );
}

/** WAN card: gauge ONLY when measured; otherwise explicit "SEM MEDIÇÃO" (never fake numbers, §421). */
export function WanCard({ link, rank, onOpen, handle }: { link: WanLink; rank?: RankingItem; onOpen?: () => void; handle?: ReactNode }) {
  const measured = rank?.score !== null && rank?.score !== undefined;
  const state = link.maintenance ? 'MAINTENANCE' : link.drain ? 'DRAIN' : !link.enabled ? 'DISABLED' : rank?.state ?? 'UNKNOWN';
  return (
    <Card
      interactive={!!onOpen}
      onClick={onOpen}
      title={
        <div className="row">
          {handle}
          <h3 style={{ margin: 0 }}>{link.name}</h3>
          <span className="small muted">{link.provider || 'provedor não informado'}</span>
        </div>
      }
      actions={<StatusBadge status={state} />}
    >
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <Gauge value={measured ? (rank!.score as number) : null} title={`Qualidade de ${link.name}`} size={110} />
        <div className="small col" style={{ gap: 2 }}>
          {measured ? (
            <>
              <span>Latência {ms(rank!.latency_ms)}</span>
              <span>Jitter {ms(rank!.jitter_ms)}</span>
              <span>Perda {pct(rank!.loss_pct, 2)}</span>
              <span>Rank #{rank!.rank}</span>
            </>
          ) : (
            <span className="badge unknown">? SEM MEDIÇÃO</span>
          )}
          <span>↓ {num(link.down_mbps)} Mbps · ↑ {num(link.up_mbps)} Mbps</span>
          <span>{link.interface} · {link.ipv4_mode}{link.ipv4_address ? ` ${link.ipv4_address}` : ''}</span>
          <span>Custo {link.cost}{link.metered ? ' · tarifado' : ''}</span>
        </div>
      </div>
    </Card>
  );
}

const ACTION_TONE: Record<string, 'ok' | 'crit' | 'warn' | 'info'> = { ACCEPT: 'ok', DROP: 'crit', REJECT: 'crit', LOG: 'info', RATE_LIMIT: 'warn' };

/** Policy as a visual card for less technical users (§368): FROM ↓ SERVICE → TO ✓/× ACTION. */
export function PolicyCard({ p, names }: { p: FirewallPolicy; names: (id: string) => string }) {
  const any = (l: string[]) => (l.length ? l.join(', ') : 'qualquer');
  return (
    <div className="card" style={{ padding: 12, opacity: p.enabled ? 1 : 0.55 }} aria-label={`Regra ${p.name}`}>
      <div className="row between">
        <strong>{p.name}</strong>
        <Badge tone={ACTION_TONE[p.action]}>{p.action === 'ACCEPT' ? '✓ PERMITIR' : p.action === 'DROP' ? '× DESCARTAR' : p.action === 'REJECT' ? '× REJEITAR' : p.action}</Badge>
      </div>
      <div className="small">
        {any(p.src_zones)} {p.src_addrs.length ? `(${p.src_addrs.map(names).join(', ')})` : ''}
        <div aria-hidden>↓ {p.services.length ? p.services.map(names).join(', ') : 'qualquer serviço'}</div>
        {any(p.dst_zones)} {p.dst_addrs.length ? `(${p.dst_addrs.map(names).join(', ')})` : ''}
      </div>
    </div>
  );
}

export function IncidentCard({ item }: { item: TimelineItem }) {
  const tone = /error|drift|gap|denied/i.test(item.kind + item.summary) ? 'warn' : 'info';
  return (
    <div className={`callout ${tone}`}>
      <div className="row between">
        <strong>{item.kind}</strong>
        <span className="small subtle">{ago(item.ts)}</span>
      </div>
      <div className="small">{item.summary}</div>
      <div className="small subtle">origem: {item.source}</div>
    </div>
  );
}
