import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ConfigDocument, LanNetwork } from '../../api/types';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { useCandidate } from '../../candidate/CandidateContext';
import { existingPrefixes, zoneOptions } from '../../candidate/refs';
import { PageHeader } from '../../components/PageHeader';
import { Button, Card, Input, Select, TextArea } from '../../design-system';
import { findOverlaps } from '../../lib/net';
import { emptyToNull } from '../../schemas/common';
import { lanSchema, type LanForm, type LanFormInput } from '../../schemas/network';

export default function LanNetworksPage() {
  const { doc } = useCandidate();
  return (
    <div className="page">
      <PageHeader title="Redes Internas" source="CANDIDATE" gate="LAN_MANAGEMENT" subtitle="+ Adicionar Rede Interna: interface, VLAN, zona, prefixos, DHCP/RA/DNS. Somente candidato." />
      <Card>
        <CollectionPanel<LanNetwork>
          collection="lan_networks"
          noun="rede interna"
          columns={[
            { key: 'n', header: 'Nome', render: (r) => r.name },
            { key: 'i', header: 'Interface', render: (r) => `${r.interface}${r.vlan_id ? `.${r.vlan_id}` : ''}` },
            { key: 'a', header: 'IPv4', render: (r) => r.ipv4_cidr ?? '—' },
            { key: 'b', header: 'IPv6', render: (r) => r.ipv6_prefix ?? '—' },
            { key: 'z', header: 'Zona', render: (r) => r.zone ?? '—' },
            { key: 'd', header: 'DHCP/RA', render: (r) => `${r.dhcp_mode} / ${r.ra_mode}` },
          ]}
          form={(init, done) => (doc ? <LanFormView initial={init} doc={doc} done={done} /> : null)}
        />
      </Card>
    </div>
  );
}

function LanFormView({ initial, doc, done }: { initial: LanNetwork | null; doc: ConfigDocument; done: (p: Record<string, unknown> | null) => void }) {
  const { register, handleSubmit, watch, formState } = useForm<LanFormInput, unknown, LanForm>({
    resolver: zodResolver(lanSchema),
    mode: 'onChange',
    defaultValues: {
      name: initial?.name ?? '', interface: initial?.interface ?? '', vlan_id: initial?.vlan_id ?? null, zone: initial?.zone ?? null,
      ipv4_cidr: initial?.ipv4_cidr ?? '', ipv6_prefix: initial?.ipv6_prefix ?? '', mtu: initial?.mtu ?? 1500, dhcp_mode: initial?.dhcp_mode ?? 'NONE',
      ra_mode: initial?.ra_mode ?? 'NONE', dns_mode: initial?.dns_mode ?? 'FIREWALL', description: initial?.description ?? '',
    },
  });
  const e = formState.errors;
  const v4 = watch('ipv4_cidr');
  const dhcp = watch('dhcp_mode');
  const overlaps = v4 ? findOverlaps(v4, existingPrefixes(doc, initial?.id)) : [];
  return (
    <form className="col" onSubmit={handleSubmit((d) => done(emptyToNull({ ...d })))} noValidate>
      <Input label="Nome" {...register('name')} error={e.name?.message} />
      <Input label="Interface" {...register('interface')} error={e.interface?.message} />
      <Input label="VLAN ID (opcional)" type="number" {...register('vlan_id', { valueAsNumber: true })} error={e.vlan_id?.message} />
      <Select label="Zona" {...register('zone')} options={zoneOptions(doc)} placeholder="— sem zona —" />
      <Input label="Gateway/prefixo IPv4" placeholder="10.110.0.1/24" {...register('ipv4_cidr')}
        error={e.ipv4_cidr?.message ?? (overlaps.length ? `Sobreposição com ${overlaps.map((o) => `${o.label} (${o.cidr})`).join(', ')}` : undefined)} />
      <Input label="Prefixo IPv6 (opcional)" {...register('ipv6_prefix')} error={e.ipv6_prefix?.message} />
      <Input label="MTU" type="number" {...register('mtu', { valueAsNumber: true })} error={e.mtu?.message} />
      <Select label="DHCPv4" {...register('dhcp_mode')} options={[{ value: 'NONE', label: 'Nenhum' }, { value: 'SERVER', label: 'Servidor' }, { value: 'RELAY', label: 'Relay' }]} />
      {dhcp === 'SERVER' && <div className="callout warn small">Já existe um servidor DHCP ativo no host (dhcpd). A validação bloqueará o apply até confirmação explícita (DHCP_CONFLICT).</div>}
      <Select label="IPv6 RA" {...register('ra_mode')} options={['NONE', 'SLAAC', 'STATEFUL', 'SLAAC_RDNSS'].map((x) => ({ value: x, label: x }))}
        hint="DHCPv6 não é obrigatório: SLAAC + RDNSS (RFC 8106) entrega DNS via RA." />
      <Select label="DNS" {...register('dns_mode')} options={['FIREWALL', 'UPSTREAM', 'CUSTOM'].map((x) => ({ value: x, label: x }))} />
      <TextArea label="Descrição" {...register('description')} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button type="submit" variant="primary" disabled={overlaps.length > 0} disabledReason="Resolva a sobreposição">Salvar no candidato</Button>
      </div>
    </form>
  );
}
