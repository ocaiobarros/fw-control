import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ConfigDocument, FirewallPolicy } from '../../api/types';
import { addrOptions, serviceOptions, zoneOptions } from '../../candidate/refs';
import { Button, Input, MultiSelect, RadioGroup, Select, Switch, TextArea } from '../../design-system';
import { t } from '../../i18n';
import { policySchema, type PolicyForm } from '../../schemas/firewall';
import { InlineObjectCreate } from './InlineObjectCreate';

/** Visual rule builder (§365): FROM / SOURCE / TO / DESTINATION / SERVICE / ACTION. Writes the candidate only. */
export function RuleBuilder({ initial, doc, done }: { initial: FirewallPolicy | null; doc: ConfigDocument; done: (p: Record<string, unknown> | null) => void }) {
  const [creating, setCreating] = useState<{ field: 'src_addrs' | 'dst_addrs'; seed: string } | null>(null);
  const { control, register, handleSubmit, watch, setValue, getValues, formState } = useForm<PolicyForm>({
    resolver: zodResolver(policySchema),
    defaultValues: {
      name: initial?.name ?? '', enabled: initial?.enabled ?? true, src_zones: initial?.src_zones ?? [], dst_zones: initial?.dst_zones ?? [],
      src_addrs: initial?.src_addrs ?? [], dst_addrs: initial?.dst_addrs ?? [], services: initial?.services ?? [], action: initial?.action ?? 'ACCEPT',
      rate_limit: initial?.rate_limit ? { ...initial.rate_limit, per: initial.rate_limit.per as 'second' | 'minute' | 'hour' } : null,
      log: initial?.log ?? false, qos_class: initial?.qos_class ?? null, description: initial?.description ?? '', tags: initial?.tags ?? [],
    },
  });
  const action = watch('action');
  const e = formState.errors;
  return (
    <form className="col" onSubmit={handleSubmit((d) => done({ ...d }))} noValidate aria-label="Editor de regra">
      <Input label="Nome da regra" {...register('name')} error={e.name?.message} />
      <Switch label="Habilitada" {...register('enabled')} />
      <fieldset className="card col" style={{ border: '1px solid var(--border)' }}>
        <legend className="small muted">FROM / SOURCE</legend>
        <Controller control={control} name="src_zones" render={({ field }) => <MultiSelect label="FROM (zonas de origem)" options={zoneOptions(doc, true)} value={field.value} onChange={field.onChange} />} />
        <Controller control={control} name="src_addrs" render={({ field }) => (
          <MultiSelect label="SOURCE (objetos)" options={addrOptions(doc)} value={field.value} onChange={field.onChange} onCreate={(q) => setCreating({ field: 'src_addrs', seed: q })} />
        )} />
      </fieldset>
      <fieldset className="card col" style={{ border: '1px solid var(--border)' }}>
        <legend className="small muted">TO / DESTINATION / SERVICE</legend>
        <Controller control={control} name="dst_zones" render={({ field }) => (
          <MultiSelect label="TO (zonas de destino; SELF = o firewall)" options={zoneOptions(doc, true)} value={field.value} onChange={field.onChange} />
        )} />
        {e.dst_zones && <span className="error small">{e.dst_zones.message}</span>}
        <Controller control={control} name="dst_addrs" render={({ field }) => (
          <MultiSelect label="DESTINATION (objetos)" options={addrOptions(doc)} value={field.value} onChange={field.onChange} onCreate={(q) => setCreating({ field: 'dst_addrs', seed: q })} />
        )} />
        <Controller control={control} name="services" render={({ field }) => <MultiSelect label="SERVICE" options={serviceOptions(doc)} value={field.value} onChange={field.onChange} />} />
      </fieldset>
      <Controller control={control} name="action" render={({ field }) => (
        <RadioGroup label="ACTION" name="action" value={field.value} onChange={(v) => field.onChange(v)}
          options={[{ value: 'ACCEPT', label: '✓ Permitir' }, { value: 'DROP', label: '× Descartar (DROP)' }, { value: 'REJECT', label: '× Rejeitar (REJECT)' }, { value: 'LOG', label: 'i Registrar e continuar' }, { value: 'RATE_LIMIT', label: '! Limitar taxa' }]} />
      )} />
      {(action === 'DROP' || action === 'REJECT') && <div className="callout info small">{t.dropVsReject}</div>}
      {action === 'RATE_LIMIT' && (
        <div className="grid cols-3">
          <Input label="Taxa" type="number" value={watch('rate_limit')?.rate ?? ''} onChange={(ev) => setValue('rate_limit', { per: 'second', burst: 5, ...(getValues('rate_limit') ?? {}), rate: Number(ev.target.value) })} />
          <Select label="Por" value={watch('rate_limit')?.per ?? 'second'} onChange={(ev) => setValue('rate_limit', { rate: 1, burst: 5, ...(getValues('rate_limit') ?? {}), per: ev.target.value as 'second' })}
            options={[{ value: 'second', label: 'segundo' }, { value: 'minute', label: 'minuto' }, { value: 'hour', label: 'hora' }]} />
          <Input label="Burst" type="number" value={watch('rate_limit')?.burst ?? ''} onChange={(ev) => setValue('rate_limit', { rate: 1, per: 'second', ...(getValues('rate_limit') ?? {}), burst: Number(ev.target.value) })} />
          {e.rate_limit && <span className="error small">{e.rate_limit.message}</span>}
        </div>
      )}
      <Switch label="Registrar (log com limite de taxa)" {...register('log')} />
      <Select label="Classe de QoS" {...register('qos_class', { setValueAs: (v: string) => v || null })} options={['PROTECTED', 'NORMAL', 'CONSTRAINED'].map((x) => ({ value: x, label: x }))} placeholder="— nenhuma —" />
      <TextArea label="Descrição" {...register('description')} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button type="submit" variant="primary">Salvar no candidato</Button>
      </div>
      {creating && (
        <InlineObjectCreate
          open
          seed={creating.seed}
          onClose={() => setCreating(null)}
          onCreated={(id) => setValue(creating.field, [...getValues(creating.field), id], { shouldDirty: true })}
        />
      )}
    </form>
  );
}
