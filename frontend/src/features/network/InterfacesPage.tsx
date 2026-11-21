import { useMemo, useState } from 'react';
import { useInterfaces } from '../../api/observed';
import { InterfaceCard } from '../../components/Cards';
import { PageHeader } from '../../components/PageHeader';
import { DataTable, Input, QueryView, Select, StatusBadge } from '../../design-system';
import { bits, num } from '../../lib/format';
import { load, save } from '../../lib/storage';

/** Scales to many interfaces: search, filter, group, table mode (virtualized) instead of 1000 animated cards (§507-508). */
export default function InterfacesPage() {
  const q = useInterfaces();
  const [filter, setFilter] = useState<{ q: string; kind: string; view: 'cards' | 'table' }>(() => load('if.filter', { q: '', kind: '', view: 'cards' }));
  const set = (f: Partial<typeof filter>) => {
    const n = { ...filter, ...f };
    setFilter(n);
    save('if.filter', n);
  };
  const rows = useMemo(
    () => (q.data?.items ?? []).filter((i) => (!filter.kind || i.kind === filter.kind) && (!filter.q || `${i.name} ${i.ipv4.join(' ')} ${i.mac}`.toLowerCase().includes(filter.q.toLowerCase()))),
    [q.data, filter],
  );
  const kinds = Array.from(new Set((q.data?.items ?? []).map((i) => i.kind ?? '?')));
  const view = rows.length > 48 ? 'table' : filter.view;
  return (
    <div className="page">
      <PageHeader title="Interfaces" source="OBSERVED" gate="INTERFACE_MANAGEMENT" subtitle="Interfaces reais do host. Alterações de interface só via candidato + gate." />
      <div className="row" style={{ marginBottom: 12 }}>
        <Input aria-label="Buscar interface" placeholder="Buscar nome, IP, MAC…" value={filter.q} onChange={(e) => set({ q: e.target.value })} />
        <Select aria-label="Tipo" value={filter.kind} onChange={(e) => set({ kind: e.target.value })} options={kinds.map((k) => ({ value: k, label: k }))} placeholder="Todos os tipos" />
        <Select aria-label="Visualização" value={filter.view} onChange={(e) => set({ view: e.target.value as 'cards' | 'table' })} options={[{ value: 'cards', label: 'Cards' }, { value: 'table', label: 'Tabela' }]} />
      </div>
      <QueryView q={q} what="ler interfaces">
        {() =>
          view === 'cards' ? (
            <div className="grid cols-3">{rows.map((i) => <InterfaceCard key={i.name} i={i} />)}</div>
          ) : (
            <DataTable
              rows={rows}
              rowKey={(r) => r.name}
              columns={[
                { key: 'n', header: 'Nome', render: (r) => <code>{r.name}</code> },
                { key: 'k', header: 'Tipo', render: (r) => r.kind ?? '—' },
                { key: 's', header: 'Estado', render: (r) => <StatusBadge status={r.state === 'UP' || r.state === 'UNKNOWN' ? 'UP' : r.state ?? 'UNKNOWN'} label={r.state ?? '?'} /> },
                { key: 'a', header: 'Endereços', render: (r) => [...r.ipv4, ...r.ipv6].join(', ') || '—' },
                { key: 'm', header: 'MTU', render: (r) => num(r.mtu) },
                { key: 'rx', header: 'RX', render: (r) => bits(r.rx_bps) },
                { key: 'tx', header: 'TX', render: (r) => bits(r.tx_bps) },
                { key: 'e', header: 'Erros/Drops', render: (r) => `${num((r.rx_errors ?? 0) + (r.tx_errors ?? 0))} / ${num((r.rx_dropped ?? 0) + (r.tx_dropped ?? 0))}` },
              ]}
            />
          )
        }
      </QueryView>
    </div>
  );
}
