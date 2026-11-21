import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ConfigDocument, Vlan } from '../../api/types';
import { existingPrefixes, zoneOptions } from '../../candidate/refs';
import { Button, Input, Select, Switch, TextArea } from '../../design-system';
import { findOverlaps } from '../../lib/net';
import { emptyToNull } from '../../schemas/common';
import { vlanSchema, type VlanForm as VF } from '../../schemas/network';

export function VlanForm({ initial, doc, parents, done }: { initial: Vlan | null; doc: ConfigDocument; parents: string[]; done: (p: Record<string, unknown> | null) => void }) {
  const { register, handleSubmit, watch, formState } = useForm<VF>({
    resolver: zodResolver(vlanSchema),
    mode: 'onChange',
    defaultValues: {
      name: initial?.name ?? '', parent: initial?.parent ?? parents[0] ?? '', vlan_id: initial?.vlan_id ?? (undefined as unknown as number),
      mtu: initial?.mtu ?? 1500, zone: initial?.zone ?? null, ipv4: initial?.ipv4 ?? '', ipv6: initial?.ipv6 ?? '', dhcp: initial?.dhcp ?? false,
      description: initial?.description ?? '',
    },
  });
  const e = formState.errors;
  const v = watch();
  const overlaps = v.ipv4 ? findOverlaps(v.ipv4, existingPrefixes(doc, initial?.id)) : [];
  const dup = doc.vlans.find((x) => x.id !== initial?.id && x.parent === v.parent && x.vlan_id === v.vlan_id);
  return (
    <form className="col" onSubmit={handleSubmit((data) => done(emptyToNull({ ...data })))} noValidate>
      <Input label="Nome" {...register('name')} error={e.name?.message} placeholder="Financeiro" />
      <Input label="Interface pai" list="vlan-parents" {...register('parent')} error={e.parent?.message} />
      <datalist id="vlan-parents">{parents.map((p) => <option key={p} value={p} />)}</datalist>
      <Input label="VLAN ID (1–4094)" type="number" {...register('vlan_id', { valueAsNumber: true })} error={e.vlan_id?.message ?? (dup ? `VLAN ${v.vlan_id} já existe em ${v.parent} (${dup.name})` : undefined)} />
      <Input label="Endereço do gateway/prefixo IPv4" {...register('ipv4')} placeholder="10.110.0.1/24"
        error={e.ipv4?.message ?? (overlaps.length ? `Sobreposição com ${overlaps.map((o) => `${o.label} (${o.cidr})`).join(', ')}` : undefined)} />
      <Input label="IPv6 (opcional)" {...register('ipv6')} placeholder="fd00:110::1/64" error={e.ipv6?.message} />
      <Input label="MTU" type="number" {...register('mtu', { valueAsNumber: true })} error={e.mtu?.message}
        hint="Maior pacote permitido na VLAN; não pode exceder o MTU da interface pai (overhead 802.1Q fica no quadro)." />
      <Select label="Zona" {...register('zone')} options={zoneOptions(doc)} placeholder="— sem zona —" />
      <Switch label="Servidor DHCP nesta VLAN (bloqueado se houver DHCP existente)" {...register('dhcp')} />
      <TextArea label="Descrição" {...register('description')} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button type="submit" variant="primary" disabled={!!dup || overlaps.length > 0} disabledReason="Resolva os conflitos acima">Salvar no candidato</Button>
      </div>
    </form>
  );
}
