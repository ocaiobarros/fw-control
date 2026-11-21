import type { Finding, ObservedRoutes, WanLink } from '../../api/types';
import { CandidateWorkspace } from '../../candidate/CandidateWorkspace';
import { CollectionEditor } from '../../candidate/CollectionEditor';
import { useApi } from '../../hooks/useApi';
import { AsyncView, Card, PageHeader, SourceBadge } from '../../components/ui';
import { FlowsNotice, toOptions, useCollection } from './common';

function ObservedRules() {
  const state = useApi<ObservedRoutes>('/observed/routes');
  return (
    <Card title={<>Regras de policy routing observadas (ip rule) <SourceBadge source="OBSERVED" /></>}>
      <AsyncView state={state} isEmpty={(d) => d.rules.length === 0} emptyText="Nenhuma regra observada.">
        {(d) => (
          <div className="table-wrap">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Família</th>
                  <th scope="col">Prioridade</th>
                  <th scope="col">Seletor</th>
                  <th scope="col">Ação</th>
                  <th scope="col">Tabela</th>
                </tr>
              </thead>
              <tbody>
                {[...d.rules]
                  .sort((a, b) => a.priority - b.priority)
                  .map((r, i) => (
                    <tr key={i}>
                      <td>{String(r.family)}</td>
                      <td className="num">{r.priority}</td>
                      <td className="mono">{r.selector || 'all'}</td>
                      <td>{r.action || 'lookup'}</td>
                      <td className="mono">{r.table ?? '—'}</td>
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

export function PolicyRoutingPage() {
  return (
    <div className="page">
      <PageHeader title="Policy Routing" source="BOTH" />
      <ObservedRules />
      <FlowsNotice />
      <CandidateWorkspace network>
        {(ctx) => <LinkGroups configId={ctx.configId} refreshKey={ctx.refreshKey} changed={ctx.changed} findings={ctx.findings} />}
      </CandidateWorkspace>
    </div>
  );
}

function LinkGroups({
  configId,
  refreshKey,
  changed,
  findings,
}: {
  configId: string;
  refreshKey: number;
  changed: () => void;
  findings: Finding[] | undefined;
}) {
  const links = useCollection<WanLink>(configId, 'wan_links', refreshKey).items;
  return (
    <>
      <p className="muted">
        Grupos de links candidatos. A seleção por aplicação/origem é feita pelas políticas SD-WAN (Rede › SD-WAN), que
        resultam em regras de policy routing na renderização.
      </p>
      <CollectionEditor
        configId={configId}
        collection="link_groups"
        title="Grupos de failover / balanceamento"
        findings={findings}
        onChanged={changed}
        refreshKey={refreshKey}
        newItem={{ mode: 'FAILOVER', members: [], description: '' }}
        fields={[
          { key: 'name', label: 'Nome', type: 'text', required: true },
          {
            key: 'mode',
            label: 'Modo',
            type: 'select',
            required: true,
            options: [
              { value: 'FAILOVER', label: 'Failover (ativo/backup)' },
              { value: 'LOAD_BALANCE', label: 'Balanceamento por fluxo (ECMP)' },
            ],
          },
          { key: 'members', label: 'Links membros', type: 'multiselect', options: toOptions(links) },
          { key: 'description', label: 'Descrição', type: 'textarea', table: false },
        ]}
      />
    </>
  );
}
