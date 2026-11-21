import type { LabStatus, SystemInfo, SystemResources } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { fmtBytes, has } from '../format';
import { Meter } from '../components/charts';
import { JournalStatusView } from '../components/JournalStatusView';
import { AsyncView, Badge, Card, JsonBlock, KeyValue, Notice, PageHeader, StateBadge, Val } from '../components/ui';

function Info() {
  const state = useApi<SystemInfo>('/system/info');
  return (
    <Card title="Produto e gates de adoção">
      <AsyncView state={state}>
        {(i) => (
          <>
            <KeyValue
              rows={[
                ['Produto', `${i.product} ${i.version}`],
                ['Modo', <Badge key="m" tone="warn">{i.mode}</Badge>],
                ['Gate', <Badge key="g" tone="crit">{i.gate}</Badge>],
                ['Host', i.hostname],
                ['Site / nó', `${i.site_id} / ${i.node_id}`],
              ]}
            />
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Gate granular</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(i.gates).map(([g, v]) => (
                  <tr key={g}>
                    <td className="mono">{g}</td>
                    <td>{v ? <Badge tone="warn">AUTORIZADO</Badge> : <Badge tone="crit">NOT AUTHORIZED</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </AsyncView>
    </Card>
  );
}

function Resources() {
  const state = useApi<SystemResources>('/system/resources', 30_000);
  return (
    <Card title="Recursos e circuit breakers">
      <AsyncView state={state}>
        {(r) => {
          const memUsed = r.mem && has(r.mem.total) && has(r.mem.available) && r.mem.total > 0 ? 1 - r.mem.available / r.mem.total : null;
          const diskUsed = r.disk && has(r.disk.total) && has(r.disk.free) && r.disk.total > 0 ? 1 - r.disk.free / r.disk.total : null;
          return (
            <>
              <KeyValue
                rows={[
                  ['Load (1/5/15)', r.load && r.load.length ? r.load.map((x) => x.toFixed(2)).join(' / ') : <Val key="l" text="sem dados" />],
                  ['CPUs', has(r.cpus) ? String(r.cpus) : <Val key="c" text="sem dados" />],
                  [
                    'Memória',
                    <Meter
                      key="m"
                      ratio={memUsed}
                      label="Memória em uso"
                      text={r.mem ? `${fmtBytes(has(r.mem.total) && has(r.mem.available) ? r.mem.total - r.mem.available : null)} de ${fmtBytes(r.mem.total)}` : 'sem dados'}
                    />,
                  ],
                  [
                    'Disco',
                    <Meter key="d" ratio={diskUsed} label="Disco em uso" text={r.disk ? `livre ${fmtBytes(r.disk.free)} de ${fmtBytes(r.disk.total)}` : 'sem dados'} />,
                  ],
                  ['Reserva de disco', r.disk ? `${fmtBytes(r.disk.reserve_bytes)} — ${r.disk.within_reserve === false ? 'VIOLADA' : r.disk.within_reserve ? 'respeitada' : 'sem dados'}` : 'sem dados'],
                ]}
              />
              {r.disk?.within_reserve === false && <Notice tone="crit">Espaço livre abaixo da reserva mínima (max(15%, 5 GiB)).</Notice>}
              <h3>Circuit breakers</h3>
              {r.breakers ? (
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Breaker</th>
                      <th scope="col">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(r.breakers).map(([k, v]) => (
                      <tr key={k}>
                        <td className="mono">{k}</td>
                        <td>
                          <StateBadge state={v} />
                          {v === 'SHED' && <span className="small muted"> — carga descartada para proteger funções prioritárias</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Val text="sem dados" />
              )}
              {r.journal && (
                <details>
                  <summary>Journal (recursos)</summary>
                  <JsonBlock value={r.journal} />
                </details>
              )}
            </>
          );
        }}
      </AsyncView>
    </Card>
  );
}

function Lab() {
  const state = useApi<LabStatus>('/lab/status', 60_000);
  return (
    <Card title="LAB (namespaces fwc-lab-*)">
      <AsyncView state={state}>
        {(l) => (
          <>
            <p>
              {l.available ? <Badge tone="ok">DISPONÍVEL</Badge> : <Badge tone="warn">INDISPONÍVEL</Badge>} {l.reason ?? ''}
            </p>
            <h3>Hard stops (aguardando o owner)</h3>
            {!l.hard_stops || l.hard_stops.length === 0 ? (
              <p className="muted">Nenhum hard stop informado.</p>
            ) : (
              <ul className="hardstops">
                {l.hard_stops.map((h, i) => (
                  <li key={i}>{typeof h === 'string' ? h : <JsonBlock value={h} />}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </AsyncView>
    </Card>
  );
}

export function SystemPage() {
  const { can } = useAuth();
  return (
    <div className="page">
      <PageHeader title="Sistema" />
      <div className="grid grid-2">
        <Info />
        <Resources />
        <Card title="Journal">
          <JournalStatusView />
        </Card>
        {can('lab.read') && <Lab />}
      </div>
    </div>
  );
}
