import type { ObservedInterfaces } from '../../api/types';
import { CandidateWorkspace } from '../../candidate/CandidateWorkspace';
import { CollectionEditor, type Item } from '../../candidate/CollectionEditor';
import { useApi } from '../../hooks/useApi';
import { AsyncView, Card, PageHeader, SourceBadge, StateBadge } from '../../components/ui';
import { useInterfaceOptions } from './common';

const dhcpOn = (it: Item) => Boolean((it.dhcp as { enabled?: boolean } | null | undefined)?.enabled);

function validateVlan(it: Item): string | null {
  const id = Number(it.vlan_id);
  if (!Number.isInteger(id) || id < 1 || id > 4094) return 'VLAN ID deve estar entre 1 e 4094.';
  if (it.mtu !== null && it.mtu !== undefined && (Number(it.mtu) < 576 || Number(it.mtu) > 9216)) return 'MTU entre 576 e 9216.';
  if (typeof it.cidr === 'string' && it.cidr && !/^[0-9a-fA-F.:]+\/\d{1,3}$/.test(it.cidr)) return 'Rede em notação CIDR.';
  return null;
}

function ObservedVlans() {
  const state = useApi<ObservedInterfaces>('/observed/interfaces');
  return (
    <Card title={<>VLANs observadas <SourceBadge source="OBSERVED" /></>}>
      <AsyncView state={state}>
        {(d) => {
          const vl = d.items.filter((i) => i.vlan_id !== null && i.vlan_id !== undefined);
          return vl.length === 0 ? (
            <p className="muted">Nenhuma VLAN observada no host.</p>
          ) : (
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Interface</th>
                  <th scope="col">Pai</th>
                  <th scope="col">VLAN ID</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Endereços</th>
                </tr>
              </thead>
              <tbody>
                {vl.map((i) => (
                  <tr key={i.name}>
                    <td className="mono">{i.name}</td>
                    <td className="mono">{i.parent ?? '—'}</td>
                    <td className="num">{i.vlan_id}</td>
                    <td>
                      <StateBadge state={i.state} />
                    </td>
                    <td className="mono small">{[...i.ipv4, ...i.ipv6].join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }}
      </AsyncView>
    </Card>
  );
}

export function VlansPage() {
  const ifaces = useInterfaceOptions();
  return (
    <div className="page">
      <PageHeader title="VLANs" source="BOTH" />
      <ObservedVlans />
      <CandidateWorkspace network>
        {(ctx) => (
          <CollectionEditor
            configId={ctx.configId}
            collection="vlans"
            title="VLANs candidatas"
            addLabel="+ VLAN"
            validate={validateVlan}
            findings={ctx.findings}
            onChanged={ctx.changed}
            refreshKey={ctx.refreshKey}
            newItem={{ mtu: 1500, dhcp: { enabled: false }, description: '' }}
            fields={[
              { key: 'parent', label: 'Interface pai', type: 'select', required: true, options: ifaces },
              { key: 'vlan_id', label: 'VLAN ID (1-4094)', type: 'number', required: true, min: 1, max: 4094 },
              { key: 'name', label: 'Nome', type: 'text', required: true },
              { key: 'cidr', label: 'Rede (CIDR)', type: 'text', nullable: true, placeholder: '10.20.0.1/24' },
              { key: 'mtu', label: 'MTU', type: 'number', min: 576, max: 9216 },
              { key: 'zone', label: 'Zona', type: 'ref', options: ctx.refs.zones },
              { key: 'dhcp.enabled', label: 'DHCP (opcional)', type: 'bool' },
              { key: 'dhcp.range_start', label: 'Início DHCP', type: 'text', nullable: true, showIf: dhcpOn, table: false },
              { key: 'dhcp.range_end', label: 'Fim DHCP', type: 'text', nullable: true, showIf: dhcpOn, table: false },
              { key: 'description', label: 'Descrição', type: 'textarea', table: false },
            ]}
          />
        )}
      </CandidateWorkspace>
    </div>
  );
}
