import { useState } from 'react';
import { useForm, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AnimatePresence, motion } from 'motion/react';
import type { ConfigDocument, ObservedInterface, WanLink } from '../../api/types';
import { existingPrefixes, groupOptions, probeSetOptions } from '../../candidate/refs';
import { Button, Checkbox, Input, Select, Stepper, TextArea } from '../../design-system';
import { t } from '../../i18n';
import { findOverlaps, isCidr } from '../../lib/net';
import { emptyToNull } from '../../schemas/common';
import { wanLinkSchema, type WanLinkForm, type WanLinkFormInput } from '../../schemas/network';

const STEPS = ['Interface', 'Endereçamento', 'Provedor', 'MTU', 'Qualidade', 'SD-WAN', 'Segurança', 'Revisão'];
const STEP_FIELDS: FieldPath<WanLinkForm>[][] = [
  ['name', 'interface'],
  ['ipv4_mode', 'ipv4_address', 'ipv4_gateway', 'additional_blocks', 'ipv6_mode', 'ipv6_gateway', 'delegated_prefix'],
  ['provider', 'link_type', 'down_mbps', 'up_mbps', 'cost', 'metered'],
  ['mtu', 'mss_policy', 'mss_value'],
  ['health_profile'],
  ['failover_group', 'lb_group', 'priority', 'weight'],
  ['nat_policy', 'enabled'],
  [],
];

/** "+ Adicionar Link" (§223, §419): intent in, candidate out. Never applies anything. */
export function WanWizard({ doc, interfaces, initial, done }: { doc: ConfigDocument; interfaces: ObservedInterface[]; initial: WanLink | null; done: (p: Record<string, unknown> | null) => void }) {
  const [step, setStep] = useState(0);
  const [blocksText, setBlocksText] = useState((initial?.additional_blocks ?? []).join('\n'));
  const { register, handleSubmit, watch, trigger, setValue, formState } = useForm<WanLinkFormInput, unknown, WanLinkForm>({
    resolver: zodResolver(wanLinkSchema),
    mode: 'onChange',
    defaultValues: {
      name: initial?.name ?? '', interface: initial?.interface ?? '', provider: initial?.provider ?? '', description: initial?.description ?? '',
      link_type: initial?.link_type ?? 'FIBER', ipv4_mode: initial?.ipv4_mode ?? 'DHCP', ipv4_address: initial?.ipv4_address ?? '',
      ipv4_gateway: initial?.ipv4_gateway ?? '', additional_blocks: initial?.additional_blocks ?? [], ipv6_mode: initial?.ipv6_mode ?? 'NONE',
      ipv6_addresses: initial?.ipv6_addresses ?? [], ipv6_gateway: initial?.ipv6_gateway ?? '', delegated_prefix: initial?.delegated_prefix ?? '',
      mtu: initial?.mtu ?? 1500, mss_policy: initial?.mss_policy ?? 'AUTO', mss_value: initial?.mss_value ?? null,
      down_mbps: initial?.down_mbps ?? (undefined as unknown as number), up_mbps: initial?.up_mbps ?? (undefined as unknown as number),
      cost: initial?.cost ?? 1, metered: initial?.metered ?? false, priority: initial?.priority ?? 100, weight: initial?.weight ?? null,
      health_profile: initial?.health_profile ?? null, failover_group: initial?.failover_group ?? null, lb_group: initial?.lb_group ?? null,
      nat_policy: initial?.nat_policy ?? 'MASQUERADE', enabled: initial?.enabled ?? true,
    },
  });
  const v = watch();
  const e = formState.errors;
  const ifObserved = interfaces.find((i) => i.name === v.interface);
  const overlaps = v.ipv4_address && isCidr(v.ipv4_address) ? findOverlaps(v.ipv4_address, existingPrefixes(doc, initial?.id)) : [];
  const badBlocks = blocksText.split(/\s|,/).filter(Boolean).filter((b) => !isCidr(b));
  const next = async () => {
    const ok = await trigger(STEP_FIELDS[step]);
    if (ok && !(step === 1 && (overlaps.length || badBlocks.length))) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };
  const syncBlocks = (txt: string) => {
    setBlocksText(txt);
    setValue('additional_blocks', txt.split(/\s|,/).filter(Boolean), { shouldValidate: true });
  };
  return (
    <form className="col" onSubmit={handleSubmit((d) => done(emptyToNull({ ...d, additional_blocks: blocksText.split(/\s|,/).filter(Boolean) })))} noValidate>
      <Stepper steps={STEPS} current={step} onStep={setStep} />
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="col">
          {step === 0 && (
            <>
              <Input label="Nome do link" placeholder="ISP-A" {...register('name')} error={e.name?.message} />
              <Select label="Interface física" {...register('interface')} error={e.interface?.message} placeholder="— escolha —"
                options={interfaces.filter((i) => i.name !== 'lo').map((i) => ({ value: i.name, label: `${i.name} · ${i.state ?? '?'} · ${i.mac ?? ''}` }))} />
              {ifObserved && (
                <div className="callout info small">
                  Auto-descoberta (somente leitura): estado {ifObserved.state ?? '?'}, MTU {ifObserved.mtu ?? '?'}, MAC {ifObserved.mac ?? '?'},
                  endereços atuais {[...ifObserved.ipv4, ...ifObserved.ipv6].join(', ') || 'nenhum'}. Nada é aplicado.
                </div>
              )}
            </>
          )}
          {step === 1 && (
            <>
              <Select label="Modo IPv4" {...register('ipv4_mode')} options={[{ value: 'DHCP', label: 'DHCP' }, { value: 'STATIC', label: 'Estático' }, { value: 'PPPOE', label: 'PPPoE' }, { value: 'NONE', label: 'Sem IPv4' }]} />
              {v.ipv4_mode === 'STATIC' && (
                <>
                  <Input label="Endereço/prefixo de trânsito" placeholder="200.10.10.2/30" {...register('ipv4_address')}
                    error={e.ipv4_address?.message ?? (overlaps.length ? `Sobreposição com ${overlaps.map((o) => `${o.label} (${o.cidr})`).join(', ')}` : undefined)} />
                  <Input label="Gateway" placeholder="200.10.10.1" {...register('ipv4_gateway')} error={e.ipv4_gateway?.message} />
                </>
              )}
              {v.ipv4_mode === 'PPPOE' && <div className="callout info small">{t.pppoeNote}</div>}
              {v.ipv4_mode !== 'NONE' && (
                <TextArea label="Blocos adicionais roteados (um por linha)" value={blocksText} onChange={(ev) => syncBlocks(ev.target.value)}
                  placeholder="200.20.20.0/28" error={badBlocks.length ? `Prefixo inválido: ${badBlocks.join(', ')}` : undefined} />
              )}
              <div className="small muted">{t.transitNote}</div>
              <Select label="Modo IPv6" {...register('ipv6_mode')} options={['NONE', 'SLAAC', 'DHCPV6', 'DHCPV6_PD', 'STATIC'].map((x) => ({ value: x, label: x }))} />
              {v.ipv6_mode === 'STATIC' && <Input label="Gateway IPv6" {...register('ipv6_gateway')} error={e.ipv6_gateway?.message} />}
              {v.ipv6_mode === 'DHCPV6_PD' && <Input label="Prefixo delegado (se fixo)" {...register('delegated_prefix')} error={e.delegated_prefix?.message} />}
            </>
          )}
          {step === 2 && (
            <>
              <Input label="Provedor" {...register('provider')} />
              <Select label="Tipo (metadado; não muda política)" {...register('link_type')}
                options={['FIBER', 'ETHERNET_TRANSIT', 'PPPoE', 'CABLE', 'DSL', 'STARLINK', 'LTE', '5G', 'RADIO', 'SATELLITE', 'OTHER'].map((x) => ({ value: x, label: x }))} />
              <div className="grid cols-2">
                <Input label="Download contratado (Mbps)" type="number" {...register('down_mbps', { valueAsNumber: true })} error={e.down_mbps?.message} />
                <Input label="Upload contratado (Mbps)" type="number" {...register('up_mbps', { valueAsNumber: true })} error={e.up_mbps?.message} />
              </div>
              <Input label="Custo (índice; ex.: fibra 1, LTE 10)" type="number" {...register('cost', { valueAsNumber: true })} error={e.cost?.message} />
              <Checkbox label="Link tarifado por uso (metered)" {...register('metered')} />
            </>
          )}
          {step === 3 && (
            <>
              <Input label="MTU" type="number" {...register('mtu', { valueAsNumber: true })} error={e.mtu?.message}
                hint="Maior pacote que a interface transmite. PPPoE usa no máximo 1492; valores maiores podem quebrar PMTUD (POTENTIAL_MTU_BLACKHOLE)." />
              {v.ipv4_mode === 'PPPOE' && v.mtu > 1492 && <div className="callout warn small">MTU {v.mtu} com PPPoE excede 1492: risco de MTU blackhole.</div>}
              <Select label="MSS clamping" {...register('mss_policy')} options={[{ value: 'AUTO', label: 'Auto (pelo MTU da rota)' }, { value: 'DISABLED', label: 'Desativado' }, { value: 'CUSTOM', label: 'Personalizado' }]} />
              {v.mss_policy === 'CUSTOM' && <Input label="MSS" type="number" {...register('mss_value', { valueAsNumber: true })} error={e.mss_value?.message} />}
            </>
          )}
          {step === 4 && (
            <>
              <Select label="Health profile (conjunto de probes)" {...register('health_profile')} options={probeSetOptions(doc)} placeholder="— nenhum (aviso: failover só por carrier não é permitido) —" />
              <div className="callout info small">{t.notMeasured} O link fica UP/DOWN por quorum de vários alvos, nunca por um único IP.</div>
            </>
          )}
          {step === 5 && (
            <>
              <Select label="Grupo de failover" {...register('failover_group')} options={groupOptions(doc)} placeholder="— nenhum —" />
              <Select label="Grupo de balanceamento" {...register('lb_group')} options={groupOptions(doc)} placeholder="— nenhum —" />
              <div className="grid cols-2">
                <Input label="Prioridade (menor = preferido)" type="number" {...register('priority', { valueAsNumber: true })} error={e.priority?.message} />
                <Input label="Peso (vazio = pela capacidade)" type="number" {...register('weight', { valueAsNumber: true })} error={e.weight?.message} />
              </div>
              <div className="small muted">{t.ecmpNote}</div>
            </>
          )}
          {step === 6 && (
            <>
              <Select label="NAT de saída" {...register('nat_policy')} options={[{ value: 'MASQUERADE', label: 'Masquerade (IP da interface)' }, { value: 'SNAT_POOL', label: 'SNAT para bloco adicional' }, { value: 'NONE', label: 'Sem NAT' }]} />
              <Checkbox label="Link habilitado no candidato" {...register('enabled')} />
              <div className="small muted">Cada link terá tabela/mark próprios gerados pelo backend (sem colidir com Tailscale). O source NAT acompanha o link escolhido (simetria de retorno).</div>
            </>
          )}
          {step === 7 && (
            <div className="col small">
              <strong>{v.name || '(sem nome)'}</strong>
              <span>Interface {v.interface} · {v.ipv4_mode}{v.ipv4_address ? ` ${v.ipv4_address} via ${v.ipv4_gateway}` : ''}</span>
              {blocksText.trim() && <span>Blocos roteados: {blocksText.split(/\s|,/).filter(Boolean).join(', ')}</span>}
              <span>IPv6: {v.ipv6_mode}</span>
              <span>{v.provider || 'provedor não informado'} · {v.link_type} · ↓{v.down_mbps} / ↑{v.up_mbps} Mbps · custo {v.cost}</span>
              <span>MTU {v.mtu} · MSS {v.mss_policy}{v.mss_value ? ` ${v.mss_value}` : ''}</span>
              <span>NAT {v.nat_policy} · prioridade {v.priority}</span>
              <div className="callout candidate">Salvar grava apenas no CANDIDATO. Rotas, tabelas, marks e probes são gerados pelo backend e só seriam aplicados após validação, simulação, revisão e autorização (WAN_LINK_MANAGEMENT: NOT AUTHORIZED).</div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <span className="spacer" />
        {step > 0 && <Button onClick={() => setStep(step - 1)}>Voltar</Button>}
        {step < STEPS.length - 1 ? <Button variant="primary" onClick={() => void next()}>Avançar</Button> : <Button type="submit" variant="primary">Salvar no candidato</Button>}
      </div>
    </form>
  );
}
