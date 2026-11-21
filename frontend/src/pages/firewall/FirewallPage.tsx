import { useState } from 'react';
import { CandidateWorkspace } from '../../candidate/CandidateWorkspace';
import { ObservedRulesetView } from '../../components/observed';
import { PageHeader, Tabs } from '../../components/ui';
import { ExplainTab } from './ExplainTab';
import { PolicyEditor } from './PolicyEditor';
import { SimulatorTab } from './SimulatorTab';

export function FirewallPage() {
  const [tab, setTab] = useState('observed');
  return (
    <div className="page">
      <PageHeader title="Firewall" source="BOTH" />
      <Tabs
        label="Seções do firewall"
        tabs={[
          { id: 'observed', label: 'Observado' },
          { id: 'candidate', label: 'Candidato' },
          { id: 'sim', label: 'Simulador (candidato)' },
          { id: 'explain', label: 'Por que passou/bloqueou? (produção observada)' },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === 'observed' && <ObservedRulesetView chainFilter={(c) => c.type !== 'nat'} />}
      {tab === 'candidate' && <CandidateWorkspace>{(ctx) => <PolicyEditor ctx={ctx} />}</CandidateWorkspace>}
      {tab === 'sim' && <SimulatorTab />}
      {tab === 'explain' && <ExplainTab />}
    </div>
  );
}
