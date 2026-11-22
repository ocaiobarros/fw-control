import { useAsn } from '../../api/observed';
import { PageHeader } from '../../components/PageHeader';
import { DataTable, EmptyState, QueryView } from '../../design-system';
import { ctBytes, num } from '../../lib/format';
import { AccountingNotice } from '../../components/AccountingNotice';

export default function AsnPage() {
  const q = useAsn();
  return (
    <div className="page">
      <PageHeader title="ASN" source="OBSERVED" subtitle="IP → prefixo → ASN → organização → país (dataset local; sem consultas externas)." />
      <QueryView q={q} what="ler ASN">
        {(d) =>
          d.dataset === 'AUSENTE' ? (
            <EmptyState title="Dataset de ASN ausente">{d.note ?? 'Forneça o dataset ip2asn em /var/lib/fw-control/datasets.'} Ausência de dataset ≠ ausência de tráfego.</EmptyState>
          ) : (
            <div className="col"><AccountingNotice accounting={d.accounting} />
            <DataTable rows={d.items} rowKey={(r) => String(r.asn)} empty="Nenhuma sessão da amostra de conntrack resolveu para um ASN do dataset." columns={[
              { key: 'a', header: 'ASN', render: (r) => `AS${r.asn}` },
              { key: 'o', header: 'Organização', render: (r) => r.org },
              { key: 'c', header: 'País', render: (r) => r.country },
              { key: 's', header: 'Sessões', render: (r) => num(r.sessions) },
              { key: 'b', header: 'Bytes', render: (r) => ctBytes(r.bytes) },
            ]} /></div>
          )
        }
      </QueryView>
    </div>
  );
}
