import type { IntelTop } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtBytes, fmtNum, has } from '../format';
import { HBar } from '../components/charts';
import { AsyncView, Card, PageHeader, Val } from '../components/ui';

const DIMENSIONS: { by: 'src' | 'dst' | 'dport' | 'protocol'; title: string; col: string }[] = [
  { by: 'src', title: 'Top origens', col: 'Origem' },
  { by: 'dst', title: 'Top destinos', col: 'Destino' },
  { by: 'dport', title: 'Top portas de destino', col: 'Porta' },
  { by: 'protocol', title: 'Top protocolos', col: 'Protocolo' },
];

function TopTable({ by, title, col }: { by: string; title: string; col: string }) {
  const state = useApi<IntelTop>(`/intel/top?by=${by}`, 60_000);
  return (
    <Card title={title}>
      <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Sem dados para esta dimensão.">
        {(d) => {
          const max = Math.max(1, ...d.items.map((i) => i.bytes).filter(has));
          return (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">{col}</th>
                    <th scope="col">Sessões</th>
                    <th scope="col">Volume</th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((i, idx) => (
                    <tr key={i.key}>
                      <td className="num">{idx + 1}</td>
                      <td className="mono">{i.key}</td>
                      <td className="num">
                        <Val text={fmtNum(i.sessions)} />
                      </td>
                      <td>
                        <HBar value={i.bytes} max={max} label={i.key} text={fmtBytes(i.bytes)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </AsyncView>
    </Card>
  );
}

export function IntelPage() {
  return (
    <div className="page">
      <PageHeader title="Inteligência" source="OBSERVED" />
      <div className="grid grid-2">
        {DIMENSIONS.map((d) => (
          <TopTable key={d.by} {...d} />
        ))}
      </div>
    </div>
  );
}
