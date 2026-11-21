import { useState } from 'react';
import type { ConfigDocument, NatKind, NatRule } from '../../api/types';
import { addrOptions, serviceOptions, zoneOptions } from '../../candidate/refs';
import { Button, Input, MultiSelect, Select, Switch, TextArea } from '../../design-system';
import { isIp } from '../../lib/net';
import { NAME_RE } from '../../schemas/common';

const KINDS: { value: NatKind; label: string; help: string }[] = [
  { value: 'MASQUERADE', label: 'MASQUERADE', help: 'Origem vira o IP da interface de saída (WAN dinâmica).' },
  { value: 'SNAT', label: 'SNAT', help: 'Origem vira um IP fixo (ex.: bloco público adicional).' },
  { value: 'DNAT', label: 'DNAT', help: 'Destino traduzido para um host interno.' },
  { value: 'PORT_FORWARD', label: 'Port forward', help: 'DNAT de uma porta específica.' },
  { value: 'ONE_TO_ONE', label: '1:1', help: 'Um IP público ↔ um IP privado (entrada e saída).' },
  { value: 'REDIRECT', label: 'Redirect', help: 'Redireciona para uma porta local do firewall.' },
];

export function NatForm({ initial, doc, done }: { initial: NatRule | null; doc: ConfigDocument; done: (p: Record<string, unknown> | null) => void }) {
  const [r, setR] = useState({
    name: initial?.name ?? '', enabled: initial?.enabled ?? true, kind: initial?.kind ?? ('MASQUERADE' as NatKind), family: initial?.family ?? 4,
    in_zones: initial?.in_zones ?? [], out_zones: initial?.out_zones ?? [], src_addrs: initial?.src_addrs ?? [], dst_addrs: initial?.dst_addrs ?? [],
    service: initial?.service ?? null, translate_addr: initial?.translate_addr ?? '', translate_port: initial?.translate_port ?? null,
    hairpin_zones: initial?.hairpin_zones ?? [], description: initial?.description ?? '', tags: initial?.tags ?? [],
  });
  const k = r.kind;
  const needsIn = ['DNAT', 'PORT_FORWARD', 'REDIRECT', 'ONE_TO_ONE'].includes(k);
  const needsOut = ['SNAT', 'MASQUERADE'].includes(k);
  const needsAddr = ['SNAT', 'DNAT', 'PORT_FORWARD', 'ONE_TO_ONE'].includes(k);
  const errors = [
    !NAME_RE.test(r.name) && 'Nome inválido',
    needsIn && !r.in_zones.length && 'Informe zona(s) de entrada',
    needsOut && !r.out_zones.length && 'Informe zona(s) de saída',
    needsAddr && !isIp(r.translate_addr) && 'Endereço traduzido inválido',
    (k === 'PORT_FORWARD' || k === 'REDIRECT') && !r.service && 'Escolha o serviço TCP/UDP',
    k === 'REDIRECT' && !r.translate_port && 'Informe a porta local',
    k === 'ONE_TO_ONE' && r.dst_addrs.length !== 1 && '1:1 requer exatamente um endereço público em destino',
    r.hairpin_zones.length > 0 && !r.dst_addrs.length && 'Hairpin requer o endereço público em destino',
  ].filter(Boolean) as string[];
  return (
    <div className="col">
      <Input label="Nome" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} />
      <Switch label="Habilitada" checked={r.enabled} onChange={(e) => setR({ ...r, enabled: e.target.checked })} />
      <Select label="Tipo" value={k} onChange={(e) => setR({ ...r, kind: e.target.value as NatKind })} options={KINDS} hint={KINDS.find((x) => x.value === k)?.help} />
      <Select label="Família" value={String(r.family)} onChange={(e) => setR({ ...r, family: Number(e.target.value) as 4 | 6 })} options={[{ value: '4', label: 'IPv4' }, { value: '6', label: 'IPv6 (NPTv6/NAT66 não equivalem a NAT44)' }]} />
      {needsIn && <MultiSelect label="Zonas de entrada" options={zoneOptions(doc)} value={r.in_zones} onChange={(v) => setR({ ...r, in_zones: v })} emptyMeansAny={false} />}
      {(needsOut || k === 'ONE_TO_ONE') && <MultiSelect label="Zonas de saída" options={zoneOptions(doc)} value={r.out_zones} onChange={(v) => setR({ ...r, out_zones: v })} emptyMeansAny={false} />}
      <MultiSelect label="Origem" options={addrOptions(doc)} value={r.src_addrs} onChange={(v) => setR({ ...r, src_addrs: v })} />
      <MultiSelect label="Destino (ex.: IP público)" options={addrOptions(doc)} value={r.dst_addrs} onChange={(v) => setR({ ...r, dst_addrs: v })} />
      {(needsIn || k === 'DNAT') && <Select label="Serviço (TCP/UDP)" value={r.service ?? ''} onChange={(e) => setR({ ...r, service: e.target.value || null })} options={serviceOptions(doc)} placeholder="— qualquer —" />}
      {needsAddr && <Input label="Traduzir para (IP)" value={r.translate_addr} onChange={(e) => setR({ ...r, translate_addr: e.target.value.trim() })} />}
      {(k === 'DNAT' || k === 'PORT_FORWARD' || k === 'REDIRECT') && (
        <Input label="Porta traduzida" type="number" value={r.translate_port ?? ''} onChange={(e) => setR({ ...r, translate_port: e.target.value ? Number(e.target.value) : null })} />
      )}
      {(k === 'DNAT' || k === 'PORT_FORWARD') && (
        <MultiSelect label="Hairpin: zonas internas que acessam pelo IP público" options={zoneOptions(doc)} value={r.hairpin_zones} onChange={(v) => setR({ ...r, hairpin_zones: v })} emptyMeansAny={false} />
      )}
      <TextArea label="Descrição" value={r.description} onChange={(e) => setR({ ...r, description: e.target.value })} />
      {errors.map((m) => <div key={m} className="error small" role="alert">{m}</div>)}
      <div className="small muted">Lembre-se: o tráfego traduzido também precisa de permissão na política de forward (o validador avisa DNAT_NOT_PERMITTED).</div>
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button variant="primary" disabled={errors.length > 0} disabledReason="Corrija os itens acima" onClick={() => done({ ...r, translate_addr: r.translate_addr || null })}>Salvar no candidato</Button>
      </div>
    </div>
  );
}
