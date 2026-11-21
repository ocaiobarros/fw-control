import type { ProbeCatalogItem } from '../../api/types';
import { CandidateWorkspace } from '../../candidate/CandidateWorkspace';
import { CollectionEditor } from '../../candidate/CollectionEditor';
import { useApi } from '../../hooks/useApi';
import { fmtDate } from '../../format';
import { AsyncView, Badge, Card, Notice, PageHeader } from '../../components/ui';
import { NO_MEASUREMENT } from './common';

function ProbeCatalog() {
  const state = useApi<{ items: ProbeCatalogItem[] }>('/network/probe-catalog');
  return (
    <Card title="Catálogo de alvos de probe">
      <p className="muted small">Referência de serviços públicos usados como alvos. Inclusão no catálogo não ativa probes.</p>
      <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Catálogo vazio.">
        {(d) => (
          <div className="table-wrap">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Provedor</th>
                  <th scope="col">Serviço</th>
                  <th scope="col">Tipo / protocolo</th>
                  <th scope="col">FQDNs</th>
                  <th scope="col">Portas</th>
                  <th scope="col">Fonte</th>
                  <th scope="col">Atualizado</th>
                  <th scope="col">Verificação</th>
                </tr>
              </thead>
              <tbody>
                {d.items.map((p, i) => (
                  <tr key={`${p.provider}-${p.service}-${i}`}>
                    <td>{p.provider}</td>
                    <td>{p.service}</td>
                    <td>
                      {p.probe_type ?? '—'} / {p.protocol ?? '—'}
                    </td>
                    <td className="mono small">{p.fqdns.join(', ') || '—'}</td>
                    <td className="mono">{p.ports.join(', ') || '—'}</td>
                    <td className="small">{p.source ?? '—'}</td>
                    <td>{fmtDate(p.last_updated)}</td>
                    <td>
                      <Badge tone={/verified/i.test(p.verification_status ?? '') && !/un/i.test(p.verification_status ?? '') ? 'ok' : 'warn'}>
                        {p.verification_status ?? 'desconhecido'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AsyncView>
    </Card>
  );
}

export function NetworkAdvancedPage() {
  return (
    <div className="page">
      <PageHeader title="Rede — Avançado" source="CANDIDATE" />
      <Notice tone="warn">{NO_MEASUREMENT}</Notice>
      <ProbeCatalog />
      <CandidateWorkspace network>
        {(ctx) => (
          <>
            <CollectionEditor
              configId={ctx.configId}
              collection="quality_profiles"
              title="Perfis de qualidade"
              findings={ctx.findings}
              onChanged={ctx.changed}
              refreshKey={ctx.refreshKey}
              newItem={{ description: '' }}
              fields={[
                { key: 'name', label: 'Nome', type: 'text', required: true },
                { key: 'max_latency_ms', label: 'Latência máx. (ms)', type: 'number', min: 0 },
                { key: 'max_jitter_ms', label: 'Jitter máx. (ms)', type: 'number', min: 0 },
                { key: 'max_loss_pct', label: 'Perda máx. (%)', type: 'number', min: 0, max: 100 },
                { key: 'min_availability_pct', label: 'Disponibilidade mín. (%)', type: 'number', min: 0, max: 100 },
                { key: 'description', label: 'Descrição', type: 'textarea', table: false },
              ]}
            />
            <CollectionEditor
              configId={ctx.configId}
              collection="probe_sets"
              title="Conjuntos de probes"
              findings={ctx.findings}
              onChanged={ctx.changed}
              refreshKey={ctx.refreshKey}
              newItem={{ probe_type: 'ICMP', targets: [], interval_s: 10, enabled: false, description: '' }}
              fields={[
                { key: 'name', label: 'Nome', type: 'text', required: true },
                {
                  key: 'probe_type',
                  label: 'Tipo',
                  type: 'select',
                  required: true,
                  options: ['ICMP', 'TCP_CONNECT', 'HTTP', 'DNS'].map((t) => ({ value: t, label: t })),
                },
                { key: 'targets', label: 'Alvos', type: 'list' },
                { key: 'interval_s', label: 'Intervalo (s)', type: 'number', min: 1 },
                {
                  key: 'enabled',
                  label: 'Ativo',
                  type: 'bool',
                  help: 'Mesmo marcado, nenhum probe é emitido enquanto o HARD STOP de tráfego para terceiros vigorar.',
                },
                { key: 'description', label: 'Descrição', type: 'textarea', table: false },
              ]}
            />
          </>
        )}
      </CandidateWorkspace>
    </div>
  );
}
