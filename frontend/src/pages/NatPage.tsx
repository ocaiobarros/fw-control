import { useState } from 'react';
import { CandidateWorkspace } from '../candidate/CandidateWorkspace';
import { CollectionEditor, type Item } from '../candidate/CollectionEditor';
import { ObservedNatView } from '../components/observed';
import { HelpBox, PageHeader, Tabs } from '../components/ui';

const kind = (it: Item) => String(it.kind ?? '');
const ingress = (it: Item) => ['DNAT', 'PORT_FORWARD', 'REDIRECT', 'ONE_TO_ONE'].includes(kind(it));
const egress = (it: Item) => ['SNAT', 'MASQUERADE', 'ONE_TO_ONE'].includes(kind(it));

export function NatPage() {
  const [tab, setTab] = useState('observed');
  return (
    <div className="page">
      <PageHeader title="NAT" source="BOTH" />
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
        <ObservedNatView />
      ) : (
        <CandidateWorkspace>
          {(ctx) => (
            <>
              <HelpBox title="NAT é separado da política de firewall">
                Uma regra de DNAT/port-forward apenas traduz o destino; o tráfego ainda precisa ser permitido por uma política
                em Firewall (o validador emite DNAT_NOT_PERMITTED quando não é). SNAT/masquerade atuam na saída (postrouting).
              </HelpBox>
              <CollectionEditor
                configId={ctx.configId}
                collection="nat"
                title="Regras NAT"
                reorderable
                numbered
                enabledToggle
                findings={ctx.findings}
                onChanged={ctx.changed}
                refreshKey={ctx.refreshKey}
                newItem={{
                  enabled: true,
                  kind: 'MASQUERADE',
                  family: 4,
                  in_zones: [],
                  out_zones: [],
                  src_addrs: [],
                  dst_addrs: [],
                  service: null,
                  translate_addr: null,
                  translate_port: null,
                  hairpin_zones: [],
                  description: '',
                  tags: [],
                }}
                fields={[
                  { key: 'name', label: 'Nome', type: 'text', required: true },
                  {
                    key: 'kind',
                    label: 'Tipo',
                    type: 'select',
                    required: true,
                    options: ['SNAT', 'MASQUERADE', 'DNAT', 'PORT_FORWARD', 'ONE_TO_ONE', 'REDIRECT'].map((k) => ({ value: k, label: k })),
                  },
                  {
                    key: 'family',
                    label: 'Família',
                    type: 'select',
                    required: true,
                    numeric: true,
                    options: [
                      { value: '4', label: 'IPv4' },
                      { value: '6', label: 'IPv6' },
                    ],
                    render: (it) => `IPv${String(it.family)}`,
                  },
                  { key: 'in_zones', label: 'Zonas de entrada', type: 'multiselect', options: ctx.refs.zones, showIf: ingress, hiddenValue: [] },
                  { key: 'out_zones', label: 'Zonas de saída', type: 'multiselect', options: ctx.refs.zones, showIf: egress, hiddenValue: [] },
                  { key: 'src_addrs', label: 'Origem', type: 'multiselect', options: ctx.refs.addrs },
                  { key: 'dst_addrs', label: 'Destino', type: 'multiselect', options: ctx.refs.addrs },
                  { key: 'service', label: 'Serviço', type: 'ref', options: ctx.refs.serviceObjects },
                  { key: 'translate_addr', label: 'Traduzir para (endereço)', type: 'text', nullable: true, showIf: (it) => kind(it) !== 'MASQUERADE' && kind(it) !== 'REDIRECT', hiddenValue: null },
                  { key: 'translate_port', label: 'Traduzir para (porta)', type: 'number', min: 1, max: 65535, showIf: (it) => ['DNAT', 'PORT_FORWARD', 'REDIRECT'].includes(kind(it)), hiddenValue: null },
                  { key: 'hairpin_zones', label: 'Hairpin (zonas internas)', type: 'multiselect', options: ctx.refs.zones, showIf: ingress, hiddenValue: [], table: false },
                  { key: 'description', label: 'Descrição', type: 'textarea', table: false },
                ]}
              />
            </>
          )}
        </CandidateWorkspace>
      )}
    </div>
  );
}
