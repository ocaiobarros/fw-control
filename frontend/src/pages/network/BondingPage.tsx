import type { ObservedInterfaces } from '../../api/types';
import { CandidateWorkspace } from '../../candidate/CandidateWorkspace';
import { CollectionEditor } from '../../candidate/CollectionEditor';
import { useApi } from '../../hooks/useApi';
import { AsyncView, Card, Notice, PageHeader, SourceBadge, StateBadge } from '../../components/ui';
import { useInterfaceOptions } from './common';

const MODES = ['802.3ad', 'active-backup', 'balance-xor', 'balance-rr', 'balance-tlb', 'balance-alb', 'broadcast'];

export function BondingPage() {
  const ifaces = useInterfaceOptions();
  const obs = useApi<ObservedInterfaces>('/observed/interfaces');
  return (
    <div className="page">
      <PageHeader title="Bonding" source="BOTH" />
      <Card title={<>Bonds observados <SourceBadge source="OBSERVED" /></>}>
        <AsyncView state={obs}>
          {(d) => {
            const bonds = d.items.filter((i) => (i.kind ?? '').toLowerCase() === 'bond');
            if (bonds.length === 0) return <p className="muted">Nenhum bond observado no host.</p>;
            return (
              <ul>
                {bonds.map((b) => (
                  <li key={b.name}>
                    <span className="mono">{b.name}</span> <StateBadge state={b.state} /> membros:{' '}
                    {d.items.filter((i) => i.parent === b.name).map((i) => i.name).join(', ') || 'sem dados'}
                  </li>
                ))}
              </ul>
            );
          }}
        </AsyncView>
      </Card>
      <Notice tone="info">
        Bonding (LACP/802.3ad) também distribui <strong>fluxos</strong> entre membros por hash: um único fluxo não excede a
        velocidade de um membro.
      </Notice>
      <CandidateWorkspace network>
        {(ctx) => (
          <CollectionEditor
            configId={ctx.configId}
            collection="bonds"
            title="Bonds candidatos"
            findings={ctx.findings}
            onChanged={ctx.changed}
            refreshKey={ctx.refreshKey}
            newItem={{ mode: '802.3ad', members: [], mtu: 1500, lacp_rate: 'slow', miimon: 100, description: '' }}
            fields={[
              { key: 'name', label: 'Nome', type: 'text', required: true, placeholder: 'bond0' },
              { key: 'mode', label: 'Modo', type: 'select', required: true, options: MODES.map((m) => ({ value: m, label: m })) },
              { key: 'members', label: 'Membros', type: 'multiselect', options: ifaces },
              { key: 'mtu', label: 'MTU', type: 'number', min: 576, max: 9216 },
              {
                key: 'lacp_rate',
                label: 'LACP rate',
                type: 'select',
                options: [
                  { value: 'slow', label: 'slow (30s)' },
                  { value: 'fast', label: 'fast (1s)' },
                ],
                showIf: (it) => it.mode === '802.3ad',
                hiddenValue: null,
              },
              { key: 'miimon', label: 'MII monitor (ms)', type: 'number', min: 0 },
              { key: 'description', label: 'Descrição', type: 'textarea', table: false },
            ]}
          />
        )}
      </CandidateWorkspace>
    </div>
  );
}
