import { useState } from 'react';
import { CandidateWorkspace } from '../candidate/CandidateWorkspace';
import { CollectionEditor } from '../candidate/CollectionEditor';
import { ObservedRoutesView } from '../components/observed';
import { Notice, PageHeader, Tabs } from '../components/ui';

export function RoutingPage() {
  const [tab, setTab] = useState('observed');
  return (
    <div className="page">
      <PageHeader title="Roteamento" source="BOTH" />
      <Tabs
        label="Origem dos dados"
        tabs={[
          { id: 'observed', label: 'Observado' },
          { id: 'candidate', label: 'Candidato' },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === 'observed' ? (
        <ObservedRoutesView />
      ) : (
        <CandidateWorkspace>
          {(ctx) => (
            <>
              <Notice tone="info">
                Rotas estáticas candidatas. Rotas não possuem identificador próprio no modelo; a posição na lista é usada como
                referência de edição.
              </Notice>
              <CollectionEditor
                configId={ctx.configId}
                collection="routes"
                title="Rotas estáticas"
                findings={ctx.findings}
                onChanged={ctx.changed}
                refreshKey={ctx.refreshKey}
                newItem={{ table: 'main', metric: 0, dev: null, gateway: null }}
                fields={[
                  { key: 'dst', label: 'Destino', type: 'text', required: true, placeholder: 'default ou 203.0.113.0/24' },
                  { key: 'gateway', label: 'Gateway', type: 'text', nullable: true, placeholder: '198.51.100.1' },
                  { key: 'dev', label: 'Interface', type: 'text', nullable: true },
                  { key: 'table', label: 'Tabela', type: 'text', required: true },
                  { key: 'metric', label: 'Métrica', type: 'number', min: 0 },
                ]}
              />
            </>
          )}
        </CandidateWorkspace>
      )}
    </div>
  );
}
