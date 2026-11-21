import { useState, type FormEvent, type ReactNode } from 'react';

export interface PacketInput {
  src: string;
  dst: string;
  proto: string;
  dport: string;
  in_iface: string;
  in_zone: string;
  icmp_type: string;
  ct_state: string;
}

export const EMPTY_PACKET: PacketInput = {
  src: '',
  dst: '',
  proto: 'TCP',
  dport: '',
  in_iface: '',
  in_zone: '',
  icmp_type: 'echo-request',
  ct_state: 'new',
};

const ICMP_TYPES = ['echo-request', 'echo-reply', 'destination-unreachable', 'time-exceeded', 'parameter-problem', 'packet-too-big'];

/** Packet description form shared by the simulator and the production path explainer. */
export function PacketForm({
  onSubmit,
  busy,
  zones,
  requireIface,
  submitLabel,
  extra,
}: {
  onSubmit: (p: PacketInput) => void;
  busy: boolean;
  /** When given, an ingress-zone selector is offered as an alternative to the interface. */
  zones?: string[];
  requireIface?: boolean;
  submitLabel: string;
  extra?: ReactNode;
}) {
  const [p, setP] = useState<PacketInput>(EMPTY_PACKET);
  const set = (k: keyof PacketInput, v: string) => setP((s) => ({ ...s, [k]: v }));
  const l4 = p.proto === 'TCP' || p.proto === 'UDP';
  const icmp = p.proto === 'ICMP' || p.proto === 'ICMPV6';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(p);
  };
  return (
    <form className="form form-grid packet-form" onSubmit={submit}>
      <label className="field">
        <span>Origem (IP)</span>
        <input required value={p.src} onChange={(e) => set('src', e.target.value)} placeholder="203.0.113.10" className="mono" />
      </label>
      <label className="field">
        <span>Destino (IP)</span>
        <input required value={p.dst} onChange={(e) => set('dst', e.target.value)} placeholder="198.51.100.20" className="mono" />
      </label>
      <label className="field">
        <span>Protocolo</span>
        <select value={p.proto} onChange={(e) => set('proto', e.target.value)}>
          {['TCP', 'UDP', 'ICMP', 'ICMPV6'].map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      </label>
      {l4 && (
        <label className="field">
          <span>Porta de destino</span>
          <input type="number" min={0} max={65535} required value={p.dport} onChange={(e) => set('dport', e.target.value)} />
        </label>
      )}
      {icmp && (
        <label className="field">
          <span>Tipo ICMP</span>
          <select value={p.icmp_type} onChange={(e) => set('icmp_type', e.target.value)}>
            {ICMP_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>Interface de entrada</span>
        <input
          required={requireIface}
          value={p.in_iface}
          onChange={(e) => set('in_iface', e.target.value)}
          placeholder="eth0"
          className="mono"
        />
      </label>
      {zones && (
        <label className="field">
          <span>…ou zona de entrada</span>
          <select value={p.in_zone} onChange={(e) => set('in_zone', e.target.value)}>
            <option value="">—</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>Estado conntrack</span>
        <select value={p.ct_state} onChange={(e) => set('ct_state', e.target.value)}>
          <option value="new">new (nova conexão)</option>
          <option value="established">established</option>
          <option value="related">related</option>
          <option value="invalid">invalid</option>
        </select>
      </label>
      {extra}
      <div className="form-actions field-wide">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Calculando…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
