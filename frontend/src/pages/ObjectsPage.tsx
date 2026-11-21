import { useState } from 'react';
import { CandidateWorkspace } from '../candidate/CandidateWorkspace';
import { CollectionEditor, formatPorts, type Item } from '../candidate/CollectionEditor';
import { ObservedRulesetView } from '../components/observed';
import { Notice, PageHeader, Tabs } from '../components/ui';

const PROTO_OPTIONS = ['TCP', 'UDP', 'ICMP', 'ICMPV6', 'PROTO'].map((p) => ({ value: p, label: p }));
const isL4 = (it: Item) => it.protocol === 'TCP' || it.protocol === 'UDP';
const isIcmp = (it: Item) => it.protocol === 'ICMP' || it.protocol === 'ICMPV6';

export function ObjectsPage() {
  const [tab, setTab] = useState('observed');
  return (
    <div className="page">
      <PageHeader title="Objetos" source="BOTH" />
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
        <>
          <Notice tone="info">
            Objetos nomeados (sets nftables) do host não são expostos pelo contrato atual de /observed/ruleset: sem dados de
            objetos observados. Endereços e portas aparecem inline nas regras abaixo.
          </Notice>
          <ObservedRulesetView chainFilter={(c) => c.type !== 'nat'} />
        </>
      ) : (
        <CandidateWorkspace>
          {(ctx) => (
            <>
              <CollectionEditor
                configId={ctx.configId}
                collection="address_objects"
                title="Objetos de endereço"
                findings={ctx.findings}
                onChanged={ctx.changed}
                refreshKey={ctx.refreshKey}
                newItem={{ kind: 'HOST', description: '' }}
                fields={[
                  { key: 'name', label: 'Nome', type: 'text', required: true },
                  {
                    key: 'kind',
                    label: 'Tipo',
                    type: 'select',
                    required: true,
                    options: [
                      { value: 'HOST', label: 'Host' },
                      { value: 'NETWORK', label: 'Rede (CIDR)' },
                      { value: 'RANGE', label: 'Faixa (a-b)' },
                      { value: 'FQDN', label: 'FQDN' },
                      { value: 'ASN', label: 'ASN' },
                      { value: 'GEO', label: 'País (ISO 3166-1 alfa-2)' },
                    ],
                  },
                  { key: 'value', label: 'Valor', type: 'text', required: true, placeholder: '192.0.2.10, 198.51.100.0/24, AS64500, BR…' },
                  { key: 'description', label: 'Descrição', type: 'textarea' },
                ]}
              />
              <CollectionEditor
                configId={ctx.configId}
                collection="address_groups"
                title="Grupos de endereço"
                findings={ctx.findings}
                onChanged={ctx.changed}
                refreshKey={ctx.refreshKey}
                newItem={{ members: [], description: '' }}
                fields={[
                  { key: 'name', label: 'Nome', type: 'text', required: true },
                  { key: 'members', label: 'Membros', type: 'multiselect', options: ctx.refs.addrs },
                  { key: 'description', label: 'Descrição', type: 'textarea' },
                ]}
              />
              <CollectionEditor
                configId={ctx.configId}
                collection="services"
                title="Objetos de serviço"
                findings={ctx.findings}
                onChanged={ctx.changed}
                refreshKey={ctx.refreshKey}
                newItem={{ protocol: 'TCP', ports: [], src_ports: [], icmp_types: [], proto_number: null, description: '' }}
                fields={[
                  { key: 'name', label: 'Nome', type: 'text', required: true },
                  { key: 'protocol', label: 'Protocolo', type: 'select', required: true, options: PROTO_OPTIONS },
                  {
                    key: 'ports',
                    label: 'Portas de destino',
                    type: 'ports',
                    showIf: isL4,
                    hiddenValue: [],
                    render: (it) => (isL4(it) ? formatPorts(it.ports) || 'qualquer' : '—'),
                  },
                  { key: 'src_ports', label: 'Portas de origem', type: 'ports', showIf: isL4, hiddenValue: [], table: false },
                  {
                    key: 'icmp_types',
                    label: 'Tipos ICMP',
                    type: 'list',
                    showIf: isIcmp,
                    hiddenValue: [],
                    help: 'Ex.: echo-request, destination-unreachable (vazio = todos)',
                  },
                  {
                    key: 'proto_number',
                    label: 'Número do protocolo',
                    type: 'number',
                    min: 0,
                    max: 255,
                    showIf: (it) => it.protocol === 'PROTO',
                    hiddenValue: null,
                  },
                  { key: 'description', label: 'Descrição', type: 'textarea', table: false },
                ]}
              />
              <CollectionEditor
                configId={ctx.configId}
                collection="service_groups"
                title="Grupos de serviço"
                findings={ctx.findings}
                onChanged={ctx.changed}
                refreshKey={ctx.refreshKey}
                newItem={{ members: [], description: '' }}
                fields={[
                  { key: 'name', label: 'Nome', type: 'text', required: true },
                  { key: 'members', label: 'Membros', type: 'multiselect', options: ctx.refs.services },
                  { key: 'description', label: 'Descrição', type: 'textarea' },
                ]}
              />
            </>
          )}
        </CandidateWorkspace>
      )}
    </div>
  );
}
