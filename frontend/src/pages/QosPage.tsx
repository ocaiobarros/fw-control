import { useState, type ReactElement } from 'react';
import type { ObservedInterfaces } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtNum, has } from '../format';
import { BlockedButton, Card, HelpBox, KeyValue, Notice, PageHeader } from '../components/ui';

type Profile = 'CONSERVADOR' | 'BALANCEADO' | 'PROTECAO_ELEVADA' | 'PERSONALIZADO';

const PROFILES: Record<Exclude<Profile, 'PERSONALIZADO'>, { label: string; reserve: number; normal: number; ceiling: number }> = {
  CONSERVADOR: { label: 'Conservador', reserve: 20, normal: 60, ceiling: 20 },
  BALANCEADO: { label: 'Balanceado', reserve: 15, normal: 70, ceiling: 15 },
  PROTECAO_ELEVADA: { label: 'Proteção Elevada', reserve: 30, normal: 55, ceiling: 15 },
};

const STEPS = [
  'Interface',
  'Capacidade do circuito',
  'Perfil',
  'Reserva protegida',
  'Alocação normal',
  'Teto restrito',
  'Revisão',
  'Simulação',
  'Aplicar',
];

interface Wizard {
  iface: string;
  downMbps: string;
  upMbps: string;
  profile: Profile;
  reserve: number;
  normal: number;
  ceiling: number;
}

function PctInput({ label, value, onChange, help }: { label: string; value: number; onChange: (v: number) => void; help: string }) {
  return (
    <label className="field">
      <span>{label} (% da capacidade)</span>
      <input type="number" min={0} max={100} value={value} onChange={(e) => onChange(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
      <small className="help">{help}</small>
    </label>
  );
}

export function QosPage() {
  const ifaces = useApi<ObservedInterfaces>('/observed/interfaces');
  const [step, setStep] = useState(0);
  const [w, setW] = useState<Wizard>({ iface: '', downMbps: '', upMbps: '', profile: 'BALANCEADO', ...PROFILES.BALANCEADO });

  const total = w.reserve + w.normal + w.ceiling;
  const down = Number(w.downMbps);
  const up = Number(w.upMbps);
  const capacityOk = down > 0 && up > 0;
  const canNext =
    (step === 0 && w.iface !== '') || (step === 1 && capacityOk) || (step >= 2 && step <= 5 ? total <= 100 : step > 5);

  const choose = (p: Profile) => {
    if (p === 'PERSONALIZADO') setW({ ...w, profile: p });
    else setW({ ...w, profile: p, reserve: PROFILES[p].reserve, normal: PROFILES[p].normal, ceiling: PROFILES[p].ceiling });
  };
  const custom = (patch: Partial<Wizard>) => setW({ ...w, ...patch, profile: 'PERSONALIZADO' });
  const mbps = (cap: number, pct: number) => (cap > 0 ? `${fmtNum(Math.round((cap * pct) / 10) / 10)} Mb/s` : '—');

  const selectedIface = ifaces.data?.items.find((i) => i.name === w.iface);

  return (
    <div className="page">
      <PageHeader title="QoS" />
      <Notice tone="warn">
        Assistente informativo. Medição de capacidade e aplicação de qdisc dependem de <strong>PENDING_EXTERNAL_LAB</strong>{' '}
        e <strong>ADOPTION_NOT_AUTHORIZED</strong>: nenhum tc/qdisc é alterado.
      </Notice>
      <ol className="wizard-steps" aria-label="Etapas do assistente">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'current' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
            <span className="wizard-num">{i + 1}</span> {s}
          </li>
        ))}
      </ol>
      <Card title={`${step + 1}. ${STEPS[step]}`}>
        {step === 0 && (
          <label className="field">
            <span>Interface de saída (circuito)</span>
            <select value={w.iface} onChange={(e) => setW({ ...w, iface: e.target.value })}>
              <option value="">— selecione —</option>
              {(ifaces.data?.items ?? []).map((i) => (
                <option key={i.name} value={i.name}>
                  {i.name} {i.kind ? `(${i.kind})` : ''}
                </option>
              ))}
            </select>
            {ifaces.error ? <small className="help">Interfaces indisponíveis.</small> : null}
          </label>
        )}
        {step === 1 && (
          <>
            <p className="muted">
              Informe a capacidade <strong>contratada e efetiva</strong> do circuito. A velocidade do link físico
              {selectedIface && has(selectedIface.speed_mbps) ? ` (${fmtNum(selectedIface.speed_mbps)} Mb/s)` : ''} não é a
              capacidade do provedor.
            </p>
            <div className="row">
              <label className="field">
                <span>Download (Mb/s)</span>
                <input type="number" min={1} value={w.downMbps} onChange={(e) => setW({ ...w, downMbps: e.target.value })} />
              </label>
              <label className="field">
                <span>Upload (Mb/s)</span>
                <input type="number" min={1} value={w.upMbps} onChange={(e) => setW({ ...w, upMbps: e.target.value })} />
              </label>
            </div>
          </>
        )}
        {step === 2 && (
          <fieldset className="field">
            <legend>Perfil</legend>
            {(['CONSERVADOR', 'BALANCEADO', 'PROTECAO_ELEVADA', 'PERSONALIZADO'] as Profile[]).map((p) => (
              <label key={p} className="field-check">
                <input type="radio" name="qos-profile" checked={w.profile === p} onChange={() => choose(p)} />
                {p === 'PERSONALIZADO' ? 'Personalizado' : PROFILES[p].label}
                {p !== 'PERSONALIZADO' && (
                  <span className="muted small">
                    {' '}
                    — reserva {PROFILES[p].reserve}% · normal {PROFILES[p].normal}% · restrito {PROFILES[p].ceiling}%
                  </span>
                )}
              </label>
            ))}
          </fieldset>
        )}
        {step === 3 && (
          <PctInput
            label="Reserva protegida"
            value={w.reserve}
            onChange={(v) => custom({ reserve: v })}
            help="Banda garantida para gerência, DNS, VPN e serviços críticos (classe PROTECTED)."
          />
        )}
        {step === 4 && (
          <PctInput label="Alocação normal" value={w.normal} onChange={(v) => custom({ normal: v })} help="Tráfego comum (classe NORMAL)." />
        )}
        {step === 5 && (
          <PctInput
            label="Teto restrito"
            value={w.ceiling}
            onChange={(v) => custom({ ceiling: v })}
            help="Limite máximo para tráfego de baixa prioridade ou suspeito (classe CONSTRAINED)."
          />
        )}
        {step >= 2 && step <= 5 && total > 100 && (
          <div className="state state-error" role="alert">
            A soma das classes ({total}%) excede 100%.
          </div>
        )}
        {step === 6 && (
          <KeyValue
            rows={[
              ['Interface', w.iface || '—'],
              ['Capacidade', `${w.downMbps || '—'} Mb/s ↓ / ${w.upMbps || '—'} Mb/s ↑`],
              ['Perfil', w.profile === 'PERSONALIZADO' ? 'Personalizado' : PROFILES[w.profile].label],
              ['Reserva protegida', `${w.reserve}% (${mbps(down, w.reserve)} ↓)`],
              ['Alocação normal', `${w.normal}% (${mbps(down, w.normal)} ↓)`],
              ['Teto restrito', `${w.ceiling}% (${mbps(down, w.ceiling)} ↓)`],
              ['Folga', `${100 - total}%`],
            ]}
          />
        )}
        {step === 7 && (
          <>
            <p className="muted">Cálculo local de alocação (não é medição nem teste de carga).</p>
            <svg viewBox="0 0 400 40" className="alloc-bar" role="img" aria-label="Distribuição da capacidade de download">
              {[
                { k: 'Reserva', v: w.reserve, c: 'var(--series-1)' },
                { k: 'Normal', v: w.normal, c: 'var(--series-3)' },
                { k: 'Restrito', v: w.ceiling, c: 'var(--series-2)' },
              ].reduce<{ x: number; els: ReactElement[] }>(
                (acc, s) => {
                  const width = (s.v / 100) * 400;
                  if (width > 0)
                    acc.els.push(
                      <g key={s.k}>
                        <rect x={acc.x} y={4} width={Math.max(0, width - 2)} height={32} rx={4} fill={s.c}>
                          <title>{`${s.k}: ${s.v}% (${mbps(down, s.v)})`}</title>
                        </rect>
                        {width > 60 && (
                          <text x={acc.x + 6} y={25} className="alloc-text">
                            {s.k} {s.v}%
                          </text>
                        )}
                      </g>,
                    );
                  acc.x += width;
                  return acc;
                },
                { x: 0, els: [] },
              ).els}
            </svg>
            <p className="small">
              Em congestionamento, PROTECTED mantém {mbps(down, w.reserve)}; CONSTRAINED nunca excede {mbps(down, w.ceiling)}.
            </p>
          </>
        )}
        {step === 8 && (
          <>
            <p>A aplicação real exige validação em LAB externo e autorização de adoção.</p>
            <BlockedButton label="Aplicar QoS" reason="PENDING_EXTERNAL_LAB / ADOPTION_NOT_AUTHORIZED" />
          </>
        )}
        <div className="form-actions">
          <button type="button" className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>
            ‹ Voltar
          </button>
          {step < STEPS.length - 1 && (
            <button type="button" className="btn btn-primary" disabled={!canNext} onClick={() => setStep(step + 1)}>
              Avançar ›
            </button>
          )}
        </div>
      </Card>
      <HelpBox title="Por que reservar banda?">
        Sem reserva, um único fluxo volumoso (ou um ataque) pode ocupar o circuito inteiro e derrubar a gerência e a VPN. A
        QoS só controla o que <em>sai</em> pela interface; para o que chega saturando o circuito, veja Proteção (mitigação
        upstream).
      </HelpBox>
    </div>
  );
}
