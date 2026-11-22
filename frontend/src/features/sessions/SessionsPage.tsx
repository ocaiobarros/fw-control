import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSessions, type SessionFilter } from '../../api/observed';
import type { Session } from '../../api/types';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Button, DataTable, Drawer, Input, QueryView, Select, StatusBadge } from '../../design-system';
import { ago, ctBytes, num } from '../../lib/format';
import { AccountingNotice } from '../../components/AccountingNotice';
import { load, save } from '../../lib/storage';

const PAGE = 200;

/** Server-side filters + pagination over a bounded sample; never a full conntrack dump per refresh (§357). */
export default function SessionsPage() {
  const [sp] = useSearchParams();
  const [f, setF] = useState<SessionFilter>(() => ({ ...load<SessionFilter>('sessions.filter', { limit: PAGE, offset: 0 }), q: sp.get('q') ?? undefined, offset: 0 }));
  const [sel, setSel] = useState<Session | null>(null);
  const q = useSessions(f);
  const set = (p: Partial<SessionFilter>) => {
    const n = { ...f, ...p, offset: p.offset ?? 0 };
    setF(n);
    save('sessions.filter', { ...n, q: undefined });
  };
  return (
    <div className="page">
      <PageHeader title="Sessões" source="OBSERVED" subtitle="Amostra limitada do conntrack (cadência lenta). UDP é FLUXO, não conexão TCP." />
      <div className="row" style={{ marginBottom: 12 }}>
        <Input aria-label="Buscar" placeholder="IP ou porta…" value={f.q ?? ''} onChange={(e) => set({ q: e.target.value || undefined })} />
        <Select aria-label="Protocolo" value={f.protocol ?? ''} onChange={(e) => set({ protocol: e.target.value || undefined })} options={['tcp', 'udp', 'icmp', 'icmpv6'].map((x) => ({ value: x, label: x.toUpperCase() }))} placeholder="Todos os protocolos" />
        <Select aria-label="NAT" value={f.nat === undefined ? '' : String(f.nat)} onChange={(e) => set({ nat: e.target.value === '' ? undefined : e.target.value === 'true' })}
          options={[{ value: 'true', label: 'Com NAT' }, { value: 'false', label: 'Sem NAT' }]} placeholder="NAT: todos" />
      </div>
      <QueryView q={q} what="ler sessões">
        {(d) => (
          <div className="col">
            <AccountingNotice accounting={d.accounting} />
            <div className="row between small muted">
              <span>{num(d.total)} sessões no snapshot · coletado {ago(d.collected_at)}</span>
              <span className="row">
                <Button size="sm" disabled={f.offset === 0} onClick={() => set({ offset: Math.max(0, f.offset - PAGE) })}>‹ Anterior</Button>
                <span>{f.offset + 1}–{Math.min(f.offset + PAGE, d.total)}</span>
                <Button size="sm" disabled={f.offset + PAGE >= d.total} onClick={() => set({ offset: f.offset + PAGE })}>Próxima ›</Button>
              </span>
            </div>
            <DataTable
              rows={d.items}
              rowKey={(r, i) => `${r.protocol}-${r.src}-${r.sport}-${r.dst}-${r.dport}-${i}`}
              onRowClick={setSel}
              virtualizeAbove={60}
              columns={[
                { key: 'p', header: 'Proto', render: (r) => r.protocol.toUpperCase() },
                { key: 's', header: 'Origem', render: (r) => <code>{r.src}{r.sport ? `:${r.sport}` : ''}</code> },
                { key: 'd', header: 'Destino', render: (r) => <code>{r.dst}{r.dport ? `:${r.dport}` : ''}</code> },
                { key: 'st', header: 'Estado', render: (r) => (r.state ? <StatusBadge status={r.state === 'ESTABLISHED' ? 'OK' : 'UNKNOWN'} label={r.state} /> : <Badge tone="neutral">fluxo {r.flow_state}</Badge>) },
                { key: 'n', header: 'NAT', render: (r) => (r.nat ? <Badge tone="info">{r.nat.type} → {r.nat.to}</Badge> : '—') },
                { key: 'b', header: 'Bytes', render: (r) => ctBytes(r.bytes) },
                { key: 't', header: 'Timeout', render: (r) => `${r.timeout}s` },
              ]}
            />
          </div>
        )}
      </QueryView>
      <Drawer open={!!sel} onClose={() => setSel(null)} title="Sessão">
        {sel && (
          <dl className="col small">
            <div><dt className="muted">Tupla original</dt><dd className="mono">{sel.protocol} {sel.src}:{sel.sport ?? '-'} → {sel.dst}:{sel.dport ?? '-'}</dd></div>
            <div><dt className="muted">Tupla de resposta</dt><dd className="mono">{sel.reply.src}:{sel.reply.sport ?? '-'} → {sel.reply.dst}:{sel.reply.dport ?? '-'}</dd></div>
            <div><dt className="muted">NAT</dt><dd>{sel.nat ? `${sel.nat.type} → ${sel.nat.to}` : 'sem tradução'}</dd></div>
            <div><dt className="muted">Estado</dt><dd>{sel.state ?? `fluxo ${sel.flow_state} (sem estado TCP)`}</dd></div>
            <div><dt className="muted">Pacotes / bytes</dt><dd>{sel.packets == null ? 'N/A' : num(sel.packets)} / {ctBytes(sel.bytes)}</dd></div>
            <div><dt className="muted">Timeout restante</dt><dd>{sel.timeout}s</dd></div>
            <div><dt className="muted">Mark</dt><dd className="mono">{sel.mark ?? '—'}</dd></div>
            <div className="callout info">Rota/política/WAN por sessão: use Firewall → “Por que passou/bloqueou?” com esta tupla.</div>
          </dl>
        )}
      </Drawer>
    </div>
  );
}
