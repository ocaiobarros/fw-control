import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ConfigDocument, SdwanPolicy } from '../../api/types';
import { addrOptions, groupOptions, linkOptions, serviceOptions, zoneOptions } from '../../candidate/refs';
import { Button, Input, MultiSelect, Select, Switch, TextArea } from '../../design-system';
import { sdwanPolicySchema, type SdwanPolicyForm as F } from '../../schemas/network';
import { PREF_LABEL, PREFERENCES, PROFILES } from './profiles';

/** "Nova política SD-WAN" (§319): origem, aplicação/perfil, preferência, critério, fallback — sem escrever rotas. */
export function SdwanPolicyForm({ initial, doc, done }: { initial: SdwanPolicy | null; doc: ConfigDocument; done: (p: Record<string, unknown> | null) => void }) {
  const { control, register, handleSubmit, watch, formState } = useForm<F>({
    resolver: zodResolver(sdwanPolicySchema),
    defaultValues: {
      name: initial?.name ?? '', enabled: initial?.enabled ?? true, src_zones: initial?.src_zones ?? [], src_addrs: initial?.src_addrs ?? [],
      dst_addrs: initial?.dst_addrs ?? [], services: initial?.services ?? [], profile: initial?.profile ?? 'WEB', preference: initial?.preference ?? 'BEST_QUALITY',
      specific_link: initial?.specific_link ?? null, group: initial?.group ?? null, fallback: initial?.fallback ?? [], description: initial?.description ?? '',
    },
  });
  const pref = watch('preference');
  const e = formState.errors;
  return (
    <form className="col" onSubmit={handleSubmit((d) => done({ ...d, specific_link: d.specific_link || null, group: d.group || null, profile: d.profile || null }))} noValidate>
      <Input label="Nome" {...register('name')} error={e.name?.message} placeholder="Teams-Financeiro" />
      <Switch label="Habilitada" {...register('enabled')} />
      <Controller control={control} name="src_zones" render={({ field }) => <MultiSelect label="Origem: zonas" options={zoneOptions(doc)} value={field.value} onChange={field.onChange} />} />
      <Controller control={control} name="src_addrs" render={({ field }) => <MultiSelect label="Origem: objetos" options={addrOptions(doc)} value={field.value} onChange={field.onChange} />} />
      <Controller control={control} name="dst_addrs" render={({ field }) => <MultiSelect label="Destino (faixas oficiais da aplicação)" options={addrOptions(doc)} value={field.value} onChange={field.onChange} />} />
      <Controller control={control} name="services" render={({ field }) => <MultiSelect label="Serviços" options={serviceOptions(doc)} value={field.value} onChange={field.onChange} />} />
      <Select label="Perfil de qualidade" {...register('profile')} options={PROFILES.map((p) => ({ value: p, label: p }))} />
      <Select label="Preferência" {...register('preference')} options={PREFERENCES.map((p) => ({ value: p, label: PREF_LABEL[p] }))} />
      {pref === 'SPECIFIC_WAN' && <Select label="Link específico" {...register('specific_link')} options={linkOptions(doc)} placeholder="— escolha —" />}
      {pref === 'WAN_GROUP' && <Select label="Grupo" {...register('group')} options={groupOptions(doc)} placeholder="— escolha —" />}
      <Controller control={control} name="fallback" render={({ field }) => (
        <MultiSelect label="Fallback (ordem)" options={linkOptions(doc)} value={field.value} onChange={field.onChange} emptyMeansAny={false} />
      )} />
      <div className="small muted">Classificação de aplicação é limitada (IPs/FQDN oficiais, portas, SNI quando visível); com TLS/ECH/QUIC a confiança é parcial.</div>
      <TextArea label="Descrição" {...register('description')} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button type="submit" variant="primary">Salvar no candidato</Button>
      </div>
    </form>
  );
}
