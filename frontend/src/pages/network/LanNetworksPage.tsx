import { useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type { LanNetwork, Vlan } from '../../api/types';
import { CandidateWorkspace, type WorkspaceCtx } from '../../candidate/CandidateWorkspace';
import { CollectionEditor, type Item } from '../../candidate/CollectionEditor';
import { BlockedButton, KeyValue, Modal, PageHeader } from '../../components/ui';
import { useCollection, useInterfaceOptions } from './common';

const STEPS = ['Identificação', 'Interface / VLAN', 'Endereçamento', 'DHCP', 'Revisão'];
const CIDR = /^[0-9a-fA-F.:]+\/\d{1,3}$/;
const IP = /^[0-9a-fA-F.:]+$/;

interface Draft {
  name: string;
  zone: string;
  interface: string;
  cidr: string;
  gateway: string;
  dhcp: boolean;
  range_start: string;
  range_end: string;
  lease: string;
  dns: string;
  description: string;
}

function check(step: number, d: Draft): string | null {
  if (step === 0 && !d.name.trim()) return 'Informe o nome da rede.';
  if (step === 1 && !d.interface) return 'Selecione a interface ou VLAN.';
  if (step === 2 && !CIDR.test(d.cidr.trim())) return 'Rede em notação CIDR (ex.: 10.10.0.0/24).';
  if (step === 2 && d.gateway.trim() && !IP.test(d.gateway.trim())) return 'Endereço do gateway inválido.';
  if (step === 3 && d.dhcp && (!IP.test(d.range_start.trim()) || !IP.test(d.range_end.trim()))) return 'Informe o início e o fim da faixa DHCP.';
  return null;
}

function toItem(d: Draft): Partial<LanNetwork> {
  return {
    name: d.name.trim(),
    zone: d.zone || null,
    interface: d.interface,
    cidr: d.cidr.trim(),
    gateway: d.gateway.trim() || null,
    dhcp: d.dhcp
      ? {
          enabled: true,
          range_start: d.range_start.trim(),
          range_end: d.range_end.trim(),
          lease_seconds: d.lease ? Number(d.lease) : null,
          dns: d.dns.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean),
        }
      : { enabled: false },
    description: d.description,
  };
}

function LanWizard({ ctx, onClose }: { ctx: WorkspaceCtx; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>({ name: '', zone: '', interface: '', cidr: '', gateway: '', dhcp: false, range_start: '', range_end: '', lease: '86400', dns: '', description: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ifaces = useInterfaceOptions();
  const vlans = useCollection<Vlan>(ctx.configId, 'vlans').items;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((s) => ({ ...s, [k]: v }));
  const next = () => {
    const e = check(step, d);
    setErr(e);
    if (!e) setStep(step + 1);
  };
  const save = async () => {
    for (let i = 0; i < 4; i += 1) {
      const e = check(i, d);
      if (e) {
        setStep(i);
        setErr(e);
        return;
      }
    }
    setBusy(true);
    setErr(null);
    try {
      await api.post(`/configs/${encodeURIComponent(ctx.configId)}/items/lan_networks`, toItem(d));
      ctx.changed();
      onClose();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const it = toItem(d);
  return (
    <Modal title="Nova rede interna (candidato)" onClose={onClose}>
      <ol className="wizard-steps wizard-steps-compact" aria-label="Etapas">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'current' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
            <span className="wizard-num">{i + 1}</span> {s}
          </li>
        ))}
      </ol>
      <div className="form form-grid">
        {step === 0 && (
          <>
            <label className="field">
              <span>Nome</span>
              <input value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="LAN-ESCRITORIO" />
            </label>
            <label className="field">
              <span>Zona de firewall</span>
              <select value={d.zone} onChange={(e) => set('zone', e.target.value)}>
                <option value="">— nenhuma —</option>
                {ctx.refs.zones.map((z) => (
                  <option key={z.value} value={z.value}>
                    {z.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field-wide">
              <span>Descrição</span>
              <input value={d.description} onChange={(e) => set('description', e.target.value)} />
            </label>
          </>
        )}
        {step === 1 && (
          <label className="field">
            <span>Interface ou VLAN</span>
            <select value={d.interface} onChange={(e) => set('interface', e.target.value)}>
              <option value="">— selecione —</option>
              <optgroup label="Interfaces observadas">
                {ifaces.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="VLANs candidatas">
                {vlans.map((v) => (
                  <option key={v.id} value={`${v.parent}.${v.vlan_id}`}>
                    {v.name} ({v.parent}.{v.vlan_id})
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
        )}
        {step === 2 && (
          <>
            <label className="field">
              <span>Rede (CIDR)</span>
              <input className="mono" value={d.cidr} onChange={(e) => set('cidr', e.target.value)} placeholder="10.10.0.0/24" />
            </label>
            <label className="field">
              <span>Gateway (endereço do firewall nesta rede)</span>
              <input className="mono" value={d.gateway} onChange={(e) => set('gateway', e.target.value)} placeholder="10.10.0.1" />
            </label>
          </>
        )}
        {step === 3 && (
          <>
            <label className="field field-check field-wide">
              <input type="checkbox" checked={d.dhcp} onChange={(e) => set('dhcp', e.target.checked)} />
              <span>Servir DHCP nesta rede (opcional)</span>
            </label>
            {d.dhcp && (
              <>
                <label className="field">
                  <span>Início da faixa</span>
                  <input className="mono" value={d.range_start} onChange={(e) => set('range_start', e.target.value)} />
                </label>
                <label className="field">
                  <span>Fim da faixa</span>
                  <input className="mono" value={d.range_end} onChange={(e) => set('range_end', e.target.value)} />
                </label>
                <label className="field">
                  <span>Lease (segundos)</span>
                  <input type="number" min={60} value={d.lease} onChange={(e) => set('lease', e.target.value)} />
                </label>
                <label className="field">
                  <span>Servidores DNS</span>
                  <input className="mono" value={d.dns} onChange={(e) => set('dns', e.target.value)} placeholder="10.10.0.1" />
                </label>
              </>
            )}
          </>
        )}
        {step === 4 && (
          <div className="field-wide">
            <KeyValue
              rows={[
                ['Nome', it.name || '—'],
                ['Zona', it.zone ?? '—'],
                ['Interface', it.interface || '—'],
                ['Rede / gateway', `${it.cidr || '—'} / ${it.gateway ?? '—'}`],
                ['DHCP', it.dhcp?.enabled ? `${it.dhcp.range_start} – ${it.dhcp.range_end}` : 'desabilitado'],
              ]}
            />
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
            <button type="button" className="btn btn-primary" disabled={busy} onClick={save}>
              {busy ? 'Salvando…' : 'Salvar na candidata'}
            </button>
            <BlockedButton label="Aplicar" reason="ADOPTION_NOT_AUTHORIZED" />
          </>
        )}
      </div>
    </Modal>
  );
}

const dhcpOn = (it: Item) => Boolean((it.dhcp as { enabled?: boolean } | null | undefined)?.enabled);

function LanBody({ ctx }: { ctx: WorkspaceCtx }) {
  const [wizard, setWizard] = useState(false);
  return (
    <>
      <CollectionEditor
        configId={ctx.configId}
        collection="lan_networks"
        title="Redes internas"
        addLabel="+ Nova rede interna"
        onAdd={() => setWizard(true)}
        findings={ctx.findings}
        onChanged={ctx.changed}
        refreshKey={ctx.refreshKey}
        fields={[
          { key: 'name', label: 'Nome', type: 'text', required: true },
          { key: 'interface', label: 'Interface', type: 'text', required: true },
          { key: 'cidr', label: 'Rede', type: 'text', required: true },
          { key: 'gateway', label: 'Gateway', type: 'text', nullable: true },
          { key: 'zone', label: 'Zona', type: 'ref', options: ctx.refs.zones },
          { key: 'dhcp.enabled', label: 'DHCP', type: 'bool' },
          { key: 'dhcp.range_start', label: 'Início DHCP', type: 'text', nullable: true, showIf: dhcpOn, table: false },
          { key: 'dhcp.range_end', label: 'Fim DHCP', type: 'text', nullable: true, showIf: dhcpOn, table: false },
          { key: 'description', label: 'Descrição', type: 'textarea', table: false },
        ]}
      />
      {wizard && <LanWizard ctx={ctx} onClose={() => setWizard(false)} />}
    </>
  );
}

export function LanNetworksPage() {
  return (
    <div className="page">
      <PageHeader title="Redes Internas" source="CANDIDATE" />
      <CandidateWorkspace network>{(ctx) => <LanBody ctx={ctx} />}</CandidateWorkspace>
    </div>
  );
}
