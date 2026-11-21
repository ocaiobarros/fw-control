import { useState } from 'react';
import type { ObservedInterfaces } from '../api/types';
import { useApi } from '../hooks/useApi';
import { CandidateWorkspace } from '../candidate/CandidateWorkspace';
import { CollectionEditor } from '../candidate/CollectionEditor';
import { AsyncView, Notice, PageHeader, SourceBadge, StateBadge, Tabs } from '../components/ui';

function ObservedZones() {
  const state = useApi<ObservedInterfaces>('/observed/interfaces');
  return (
    <>
      <div className="row">
        <SourceBadge source="OBSERVED" />
      </div>
      <Notice tone="info">
        O host de produção não possui o conceito de zona: o ruleset observado casa interfaces diretamente. Abaixo, as
        interfaces observadas que podem ser atribuídas a zonas na configuração candidata.
      </Notice>
      <AsyncView state={state} isEmpty={(d) => d.items.length === 0}>
        {(d) => (
          <table className="table table-compact">
            <thead>
              <tr>
                <th scope="col">Interface</th>
                <th scope="col">Tipo</th>
                <th scope="col">Estado</th>
                <th scope="col">Endereços</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((i) => (
                <tr key={i.name}>
                  <td className="mono">{i.name}</td>
                  <td>{i.kind ?? '—'}</td>
                  <td>
                    <StateBadge state={i.state} />
                  </td>
                  <td className="mono small">{[...i.ipv4, ...i.ipv6].join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AsyncView>
    </>
  );
}

export function ZonesPage() {
  const [tab, setTab] = useState('observed');
  return (
    <div className="page">
      <PageHeader title="Zonas" source="BOTH" />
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
        <ObservedZones />
      ) : (
        <CandidateWorkspace>
          {(ctx) => (
            <CollectionEditor
              configId={ctx.configId}
              collection="zones"
              title="Zonas"
              findings={ctx.findings}
              onChanged={ctx.changed}
              newItem={{ interfaces: [], antispoof: 'OFF', description: '' }}
              fields={[
                { key: 'name', label: 'Nome', type: 'text', required: true, help: 'SELF é reservado para o próprio firewall.' },
                { key: 'interfaces', label: 'Interfaces', type: 'list', help: 'Ex.: eth0, wg*, vlan10 (curinga * no final)' },
                {
                  key: 'antispoof',
                  label: 'Anti-spoofing',
                  type: 'select',
                  required: true,
                  options: [
                    { value: 'OFF', label: 'Desligado' },
                    { value: 'LOOSE', label: 'Loose (RFC 3704)' },
                    { value: 'STRICT', label: 'Strict (RFC 3704)' },
                    { value: 'POLICY_BASED', label: 'Baseado em política' },
                  ],
                },
                { key: 'description', label: 'Descrição', type: 'textarea' },
              ]}
            />
          )}
        </CandidateWorkspace>
      )}
    </div>
  );
}
