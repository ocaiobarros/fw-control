import { useState, type FormEvent } from 'react';
import type { PacketInput } from '../../api/types';
import { Button, Input, Select } from '../../design-system';
import { isIp } from '../../lib/net';

const ICMP4 = ['echo-request', 'destination-unreachable', 'time-exceeded', 'parameter-problem'];
const ICMP6 = ['echo-request', 'packet-too-big', 'destination-unreachable', 'time-exceeded', 'parameter-problem', 'nd-neighbor-solicit', 'nd-router-advert'];

export function PacketForm({ onSubmit, busy, ifaceLabel = 'Interface de entrada', ifaces, zones, initial }: {
  onSubmit: (p: PacketInput) => void; busy?: boolean; ifaceLabel?: string; ifaces?: string[]; zones?: string[]; initial?: Partial<PacketInput>;
}) {
  const [p, setP] = useState<PacketInput>({ src: '10.0.0.25', dst: '8.8.8.8', proto: 'UDP', dport: 53, in_iface: '', ct_state: 'new', icmp_type: null, ...initial });
  const icmp = p.proto === 'ICMP' || p.proto === 'ICMPV6';
  const sErr = p.src && !isIp(p.src) ? 'IP inválido' : undefined;
  const dErr = p.dst && !isIp(p.dst) ? 'IP inválido' : undefined;
  const fam = (s: string) => (s.includes(':') ? 6 : 4);
  const famErr = !sErr && !dErr && fam(p.src) !== fam(p.dst) ? 'Origem e destino de famílias diferentes' : undefined;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({ ...p, icmp_type: icmp ? p.icmp_type || (p.proto === 'ICMP' ? 'echo-request' : 'echo-request') : null, in_iface: p.in_iface || undefined, in_zone: p.in_zone || undefined });
  };
  return (
    <form className="grid cols-4" onSubmit={submit} style={{ alignItems: 'end' }} aria-label="Pacote de teste">
      <Input label="Origem" value={p.src} onChange={(e) => setP({ ...p, src: e.target.value.trim() })} error={sErr ?? famErr} />
      <Input label="Destino" value={p.dst} onChange={(e) => setP({ ...p, dst: e.target.value.trim() })} error={dErr} />
      <Select label="Protocolo" value={p.proto} onChange={(e) => setP({ ...p, proto: e.target.value as PacketInput['proto'] })} options={['TCP', 'UDP', 'ICMP', 'ICMPV6'].map((x) => ({ value: x, label: x }))} />
      {icmp ? (
        <Select label="Tipo ICMP" value={p.icmp_type ?? ''} onChange={(e) => setP({ ...p, icmp_type: e.target.value })} options={(p.proto === 'ICMP' ? ICMP4 : ICMP6).map((x) => ({ value: x, label: x }))} />
      ) : (
        <Input label="Porta destino" type="number" min={0} max={65535} value={p.dport} onChange={(e) => setP({ ...p, dport: Number(e.target.value) })} />
      )}
      {ifaces ? (
        <Select label={ifaceLabel} value={p.in_iface ?? ''} onChange={(e) => setP({ ...p, in_iface: e.target.value })} options={ifaces.map((x) => ({ value: x, label: x }))} placeholder="— escolha —" />
      ) : (
        <Input label={ifaceLabel} value={p.in_iface ?? ''} onChange={(e) => setP({ ...p, in_iface: e.target.value.trim() })} />
      )}
      {zones && <Select label="ou zona de entrada" value={p.in_zone ?? ''} onChange={(e) => setP({ ...p, in_zone: e.target.value })} options={zones.map((z) => ({ value: z, label: z }))} placeholder="—" />}
      <Select label="Estado conntrack" value={p.ct_state ?? 'new'} onChange={(e) => setP({ ...p, ct_state: e.target.value as PacketInput['ct_state'] })}
        options={['new', 'established', 'related', 'invalid'].map((x) => ({ value: x, label: x }))} />
      <Button type="submit" variant="primary" loading={busy} disabled={!!(sErr || dErr || famErr) || (!p.in_iface && !p.in_zone)} disabledReason="Informe IPs válidos e a interface/zona de entrada">
        Simular
      </Button>
    </form>
  );
}
