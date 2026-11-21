import { useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type { LinkGroup, MssMode, ProbeSet, QualityProfile, WanAddressing, WanLink } from '../../api/types';
import { BlockedButton, KeyValue, Modal, Notice } from '../../components/ui';
import { toOptions, useCollection, useInterfaceOptions } from './common';

const STEPS = [
  'Interface',
  'Tipo de endereçamento',
  'IP / gateway e blocos roteados',
  'Provedor e banda',
  'MTU e MSS',
  'Perfil de saúde',
  'Grupo de failover / balanceamento',
  'Revisão',
];

const ADDRESSING: { v: WanAddressing; label: string; help: string }[] = [
  { v: 'DHCP', label: 'DHCP', help: 'Endereço IPv4 recebido do provedor.' },
  { v: 'STATIC', label: 'Estático', help: 'IPv4 fixo e gateway informados manualmente.' },
  { v: 'PPPOE', label: 'PPPoE', help: 'Sessão PPPoE (credenciais não são coletadas por esta tela).' },
  { v: 'IPV6', label: 'IPv6', help: 'Somente IPv6 (SLAAC/DHCPv6-PD ou estático).' },
  { v: 'DUAL_STACK', label: 'Dual-stack', help: 'IPv4 e IPv6 no mesmo link.' },
];

type Draft = {
  name: string;
  interface: string;
  addressing: WanAddressing;
  ipv4_cidr: string;
  gateway4: string;
  ipv6_cidr: string;
  gateway6: string;
  routed_blocks: string;
  pppoe_username: string;
  provider: string;
  bandwidth_down_mbps: string;
  bandwidth_up_mbps: string;
  cost: string;
  mtu: string;
  mss_mode: MssMode;
  mss_value: string;
  quality_profile: string;
  probe_set: string;
  link_group: string;
  role: 'PRIMARY' | 'BACKUP' | 'ACTIVE';
};

const INITIAL: Draft = {
  name: '',
  interface: '',
  addressing: 'DHCP',
  ipv4_cidr: '',
  gateway4: '',
  ipv6_cidr: '',
  gateway6: '',
  routed_blocks: '',
  pppoe_username: '',
  provider: '',
  bandwidth_down_mbps: '',
  bandwidth_up_mbps: '',
  cost: '',
  mtu: '1500',
  mss_mode: 'AUTO',
  mss_value: '',
  quality_profile: '',
  probe_set: '',
  link_group: '',
  role: 'PRIMARY',
};

const CIDR4 = /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/;
const IP4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const CIDR6 = /^[0-9a-fA-F:]+\/\d{1,3}$/;
const IP6 = /^[0-9a-fA-F:]+$/;

const num = (s: string) => (s.trim() === '' ? null : Number(s));
const nul = (s: string) => (s.trim() === '' ? null : s.trim());

function stepError(step: number, d: Draft): string | null {
  const v4 = d.addressing === 'STATIC' || d.addressing === 'DUAL_STACK';
  const v6 = d.addressing === 'IPV6' || d.addressing === 'DUAL_STACK';
  switch (step) {
    case 0:
      return d.interface ? null : 'Selecione a interface.';
    case 2:
      if (v4 && !CIDR4.test(d.ipv4_cidr.trim())) return 'IPv4 deve estar em notação CIDR (ex.: 203.0.113.2/30).';
      if (v4 && !IP4.test(d.gateway4.trim())) return 'Gateway IPv4 inválido.';
      if (v6 && d.ipv6_cidr.trim() && !CIDR6.test(d.ipv6_cidr.trim())) return 'IPv6 deve estar em notação CIDR.';
      if (v6 && d.gateway6.trim() && !IP6.test(d.gateway6.trim())) return 'Gateway IPv6 inválido.';
      if (d.addressing === 'PPPOE' && !d.pppoe_username.trim()) return 'Informe o usuário PPPoE.';
      return null;
    case 3:
      if (!d.name.trim()) return 'Informe o nome do link.';
      if (!(Number(d.bandwidth_down_mbps) > 0) || !(Number(d.bandwidth_up_mbps) > 0)) return 'Informe a banda contratada (download e upload).';
      return null;
    case 4: {
      const mtu = Number(d.mtu);
      if (!(mtu >= 576 && mtu <= 9216)) return 'MTU entre 576 e 9216.';
      if (d.mss_mode === 'CUSTOM' && !(Number(d.mss_value) >= 536 && Number(d.mss_value) <= mtu - 40)) return `MSS entre 536 e ${mtu - 40}.`;
      return null;
    }
    default:
      return null;
  }
}

function toItem(d: Draft): Partial<WanLink> {
  const v4 = d.addressing === 'STATIC' || d.addressing === 'DUAL_STACK';
  const v6 = d.addressing === 'IPV6' || d.addressing === 'DUAL_STACK';
  return {
    name: d.name.trim(),
    enabled: true,
    interface: d.interface,
    addressing: d.addressing,
    ipv4_cidr: v4 ? nul(d.ipv4_cidr) : null,
    gateway4: v4 ? nul(d.gateway4) : null,
    ipv6_cidr: v6 ? nul(d.ipv6_cidr) : null,
    gateway6: v6 ? nul(d.gateway6) : null,
    routed_blocks: d.routed_blocks.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean),
    pppoe_username: d.addressing === 'PPPOE' ? nul(d.pppoe_username) : null,
    provider: nul(d.provider),
    bandwidth_down_mbps: num(d.bandwidth_down_mbps),
    bandwidth_up_mbps: num(d.bandwidth_up_mbps),
    cost: num(d.cost),
    mtu: num(d.mtu),
    mss_mode: d.mss_mode,
    mss_value: d.mss_mode === 'CUSTOM' ? num(d.mss_value) : null,
    quality_profile: nul(d.quality_profile),
    probe_set: nul(d.probe_set),
    link_group: nul(d.link_group),
    role: d.role,
    description: '',
  };
}

export function WanWizard({ configId, onClose, onSaved }: { configId: string; onClose: () => void; onSaved: () => void }) {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(INITIAL);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ifaces = useInterfaceOptions();
  const profiles = useCollection<QualityProfile>(configId, 'quality_profiles').items;
  const probes = useCollection<ProbeSet>(configId, 'probe_sets').items;
  const groups = useCollection<LinkGroup>(configId, 'link_groups').items;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((s) => ({ ...s, [k]: v }));

  const next = () => {
    const e = stepError(step, d);
    setErr(e);
    if (!e) setStep(step + 1);
  };

  const save = async () => {
    for (let i = 0; i < STEPS.length; i += 1) {
      const e = stepError(i, d);
      if (e) {
        setStep(i);
        setErr(e);
        return;
      }
    }
    setBusy(true);
    setErr(null);
    try {
      await api.post(`/configs/${encodeURIComponent(configId)}/items/wan_links`, toItem(d));
      onSaved();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const item = toItem(d);
  const v4 = d.addressing === 'STATIC' || d.addressing === 'DUAL_STACK';
  const v6 = d.addressing === 'IPV6' || d.addressing === 'DUAL_STACK';

  return (
    <Modal title="Adicionar link de Internet (candidato)" onClose={onClose}>
      <ol className="wizard-steps wizard-steps-compact" aria-label="Etapas">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'current' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
            <span className="wizard-num">{i + 1}</span> {s}
          </li>
        ))}
      </ol>
      <h3>
        {step + 1}. {STEPS[step]}
      </h3>
      <div className="form form-grid">
        {step === 0 && (
          <label className="field">
            <span>Interface física / VLAN</span>
            <select value={d.interface} onChange={(e) => set('interface', e.target.value)}>
              <option value="">— selecione —</option>
              {ifaces.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <small className="help">Lista de interfaces observadas (somente leitura).</small>
          </label>
        )}
        {step === 1 && (
          <fieldset className="field field-wide">
            <legend>Endereçamento</legend>
            {ADDRESSING.map((a) => (
              <label key={a.v} className="field-check">
                <input type="radio" name="wan-addr" checked={d.addressing === a.v} onChange={() => set('addressing', a.v)} />
                <strong>{a.label}</strong> <span className="muted small">— {a.help}</span>
              </label>
            ))}
          </fieldset>
        )}
        {step === 2 && (
          <>
            {d.addressing === 'DHCP' && <p className="muted field-wide">Endereço e gateway virão do DHCP do provedor.</p>}
            {d.addressing === 'PPPOE' && (
              <label className="field">
                <span>Usuário PPPoE</span>
                <input value={d.pppoe_username} onChange={(e) => set('pppoe_username', e.target.value)} autoComplete="off" />
                <small className="help">A senha PPPoE não é coletada nem armazenada por esta tela.</small>
              </label>
            )}
            {v4 && (
              <>
                <label className="field">
                  <span>IPv4 (CIDR)</span>
                  <input className="mono" value={d.ipv4_cidr} onChange={(e) => set('ipv4_cidr', e.target.value)} placeholder="203.0.113.2/30" />
                </label>
                <label className="field">
                  <span>Gateway IPv4</span>
                  <input className="mono" value={d.gateway4} onChange={(e) => set('gateway4', e.target.value)} placeholder="203.0.113.1" />
                </label>
              </>
            )}
            {v6 && (
              <>
                <label className="field">
                  <span>IPv6 (CIDR, opcional se SLAAC)</span>
                  <input className="mono" value={d.ipv6_cidr} onChange={(e) => set('ipv6_cidr', e.target.value)} placeholder="2001:db8:1::2/64" />
                </label>
                <label className="field">
                  <span>Gateway IPv6 (opcional)</span>
                  <input className="mono" value={d.gateway6} onChange={(e) => set('gateway6', e.target.value)} placeholder="2001:db8:1::1" />
                </label>
              </>
            )}
            <label className="field field-wide">
              <span>Blocos roteados adicionais (opcional)</span>
              <input className="mono" value={d.routed_blocks} onChange={(e) => set('routed_blocks', e.target.value)} placeholder="198.51.100.0/29, 2001:db8:100::/48" />
              <small className="help">Prefixos que o provedor roteia para este link (ex.: bloco público para NAT 1:1).</small>
            </label>
          </>
        )}
        {step === 3 && (
          <>
            <label className="field">
              <span>Nome do link</span>
              <input required value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="WAN-FIBRA-1" />
            </label>
            <label className="field">
              <span>Provedor</span>
              <input value={d.provider} onChange={(e) => set('provider', e.target.value)} />
            </label>
            <label className="field">
              <span>Banda contratada — download (Mb/s)</span>
              <input type="number" min={1} value={d.bandwidth_down_mbps} onChange={(e) => set('bandwidth_down_mbps', e.target.value)} />
            </label>
            <label className="field">
              <span>Banda contratada — upload (Mb/s)</span>
              <input type="number" min={1} value={d.bandwidth_up_mbps} onChange={(e) => set('bandwidth_up_mbps', e.target.value)} />
            </label>
            <label className="field">
              <span>Custo relativo (opcional)</span>
              <input type="number" min={0} value={d.cost} onChange={(e) => set('cost', e.target.value)} />
              <small className="help">Usado pelo critério "menor custo saudável" do SD-WAN.</small>
            </label>
          </>
        )}
        {step === 4 && (
          <>
            <label className="field">
              <span>MTU</span>
              <input type="number" min={576} max={9216} value={d.mtu} onChange={(e) => set('mtu', e.target.value)} />
              <small className="help">PPPoE normalmente usa 1492.</small>
            </label>
            <label className="field">
              <span>MSS clamping</span>
              <select value={d.mss_mode} onChange={(e) => set('mss_mode', e.target.value as MssMode)}>
                <option value="AUTO">Auto (clamp ao PMTU)</option>
                <option value="DISABLED">Desabilitado</option>
                <option value="CUSTOM">Personalizado</option>
              </select>
            </label>
            {d.mss_mode === 'CUSTOM' && (
              <label className="field">
                <span>MSS (bytes)</span>
                <input type="number" min={536} value={d.mss_value} onChange={(e) => set('mss_value', e.target.value)} />
              </label>
            )}
          </>
        )}
        {step === 5 && (
          <>
            <Notice tone="warn">Probes ativos estão desabilitados (HARD STOP: tráfego para terceiros). O perfil fica configurado, sem medição.</Notice>
            <label className="field">
              <span>Perfil de qualidade</span>
              <select value={d.quality_profile} onChange={(e) => set('quality_profile', e.target.value)}>
                <option value="">— nenhum —</option>
                {toOptions(profiles).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Conjunto de probes</span>
              <select value={d.probe_set} onChange={(e) => set('probe_set', e.target.value)}>
                <option value="">— nenhum —</option>
                {toOptions(probes).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {step === 6 && (
          <>
            <label className="field">
              <span>Grupo</span>
              <select value={d.link_group} onChange={(e) => set('link_group', e.target.value)}>
                <option value="">— nenhum —</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.mode === 'FAILOVER' ? 'failover' : 'balanceamento'})
                  </option>
                ))}
              </select>
              <small className="help">Grupos são definidos em Rede › Policy Routing.</small>
            </label>
            <label className="field">
              <span>Papel no grupo</span>
              <select value={d.role} onChange={(e) => set('role', e.target.value as Draft['role'])}>
                <option value="PRIMARY">Primário</option>
                <option value="BACKUP">Backup</option>
                <option value="ACTIVE">Ativo (balanceamento)</option>
              </select>
            </label>
            <p className="small muted field-wide">
              Balanceamento distribui fluxos (não soma banda de um único fluxo). Failover não preserva sessões.
            </p>
          </>
        )}
        {step === 7 && (
          <div className="field-wide">
            <KeyValue
              rows={[
                ['Nome', item.name || '—'],
                ['Interface', item.interface || '—'],
                ['Endereçamento', item.addressing ?? '—'],
                ['IPv4 / gateway', `${item.ipv4_cidr ?? '—'} / ${item.gateway4 ?? '—'}`],
                ['IPv6 / gateway', `${item.ipv6_cidr ?? '—'} / ${item.gateway6 ?? '—'}`],
                ['Blocos roteados', item.routed_blocks?.length ? item.routed_blocks.join(', ') : '—'],
                ['Provedor', item.provider ?? '—'],
                ['Banda', `${item.bandwidth_down_mbps ?? '—'} ↓ / ${item.bandwidth_up_mbps ?? '—'} ↑ Mb/s`],
                ['MTU / MSS', `${item.mtu ?? '—'} / ${item.mss_mode}${item.mss_value ? ` ${item.mss_value}` : ''}`],
                ['Perfil / probes', `${profiles.find((p) => p.id === item.quality_profile)?.name ?? '—'} / ${probes.find((p) => p.id === item.probe_set)?.name ?? '—'}`],
                ['Grupo / papel', `${groups.find((g) => g.id === item.link_group)?.name ?? '—'} / ${item.role}`],
              ]}
            />
            <p className="muted small">Salvar grava o link apenas na versão candidata. Nada é configurado no host.</p>
          </div>
        )}
      </div>
      {err && (
        <div className="state state-error" role="alert">
          {err}
        </div>
      )}
      <div className="form-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn" disabled={step === 0} onClick={() => { setErr(null); setStep(step - 1); }}>
          ‹ Voltar
        </button>
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn btn-primary" onClick={next}>
            Avançar ›
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
              {busy ? 'Salvando…' : 'Salvar na candidata'}
            </button>
            <BlockedButton label="Aplicar" reason="ADOPTION_NOT_AUTHORIZED" />
          </>
        )}
      </div>
    </Modal>
  );
}
