import type { IntelAsn } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtBytes, fmtNum } from '../format';
import { AsyncView, PageHeader, Val } from '../components/ui';

export function AsnPage() {
  const state = useApi<IntelAsn>('/intel/asn', 120_000);
  return (
    <div className="page">
      <PageHeader title="ASN" source="OBSERVED" />
      <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Sem dados de ASN (dataset ausente ou sem tráfego).">
        {(d) => (
          <>
            <p className="muted small">Dataset: {d.dataset ?? 'não informado'}. Atribuição ASN é aproximada.</p>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">ASN</th>
                    <th scope="col">Organização</th>
                    <th scope="col">País</th>
                    <th scope="col">Sessões</th>
                    <th scope="col">Volume</th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((a) => (
                    <tr key={String(a.asn)}>
                      <td className="mono">AS{String(a.asn).replace(/^AS/i, '')}</td>
                      <td>{a.org ?? '—'}</td>
                      <td>{a.country ?? '—'}</td>
                      <td className="num">
                        <Val text={fmtNum(a.sessions)} />
                      </td>
                      <td className="num">
                        <Val text={fmtBytes(a.bytes)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </AsyncView>
    </div>
  );
}
