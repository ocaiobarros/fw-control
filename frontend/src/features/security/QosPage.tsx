import { useState } from 'react';
import { useInterfaces } from '../../api/observed';
import { PageHeader } from '../../components/PageHeader';
import { Button, Card, Input, RadioGroup, Select, Slider, Stepper, Tooltip } from '../../design-system';
import { t } from '../../i18n';

const STEPS = ['Interface', 'Capacidade do circuito', 'Perfil', 'Reserva protegida', 'Alocação normal', 'Teto restrito', 'Revisão', 'Simulação', 'Aplicar'];
const PROFILES: Record<string, [number, number, number]> = { Conservador: [20, 60, 20], Balanceado: [30, 50, 20], 'Proteção Elevada': [45, 40, 15] };

/** QoS wizard (§292): the user never configures qdiscs. Apply blocked: PENDING_EXTERNAL_LAB + gate QOS. */
export default function QosPage() {
  const ifs = useInterfaces();
  const [step, setStep] = useState(0);
  const [iface, setIface] = useState('');
  const [down, setDown] = useState(500);
  const [up, setUp] = useState(250);
  const [profile, setProfile] = useState('Balanceado');
  const [alloc, setAlloc] = useState<[number, number, number]>(PROFILES.Balanceado);
  const pick = (p: string) => {
    setProfile(p);
    if (PROFILES[p]) setAlloc(PROFILES[p]);
  };
  const sum = alloc[0] + alloc[1] + alloc[2];
  return (
    <div className="page">
      <PageHeader title="QoS / Traffic Protection" source="CANDIDATE" gate="QOS" subtitle="Classes PROTECTED / NORMAL / CONSTRAINED. Sem reescrever DSCP/ECN sem política explícita (RFC 2474/3168)." />
      <Card>
        <Stepper steps={STEPS} current={step} onStep={setStep} />
        {step === 0 && <Select label="Interface" value={iface} onChange={(e) => setIface(e.target.value)} options={(ifs.data?.items ?? []).map((i) => ({ value: i.name, label: i.name }))} placeholder="— escolha —" />}
        {step === 1 && (
          <div className="grid cols-2">
            <Input label="Download contratado (Mbps)" type="number" value={down} onChange={(e) => setDown(Number(e.target.value))} />
            <Input label="Upload contratado (Mbps)" type="number" value={up} onChange={(e) => setUp(Number(e.target.value))} />
          </div>
        )}
        {step === 2 && <RadioGroup label="Perfil" name="qos-profile" value={profile} onChange={pick} options={['Conservador', 'Balanceado', 'Proteção Elevada', 'Personalizado'].map((x) => ({ value: x, label: x }))} />}
        {step === 3 && <Slider label="Reserva PROTECTED" value={alloc[0]} min={5} max={80} unit="%" onChange={(v) => { setProfile('Personalizado'); setAlloc([v, alloc[1], alloc[2]]); }} />}
        {step === 4 && <Slider label="Alocação NORMAL" value={alloc[1]} min={10} max={90} unit="%" onChange={(v) => { setProfile('Personalizado'); setAlloc([alloc[0], v, alloc[2]]); }} />}
        {step === 5 && <Slider label="Teto CONSTRAINED" value={alloc[2]} min={5} max={60} unit="%" onChange={(v) => { setProfile('Personalizado'); setAlloc([alloc[0], alloc[1], v]); }} />}
        {step === 6 && (
          <div className="small col">
            <span>Interface: {iface || '—'} · ↓{down} / ↑{up} Mbps · perfil {profile}</span>
            <span>PROTECTED {alloc[0]}% · NORMAL {alloc[1]}% · CONSTRAINED {alloc[2]}% {sum !== 100 && <strong className="error">(soma {sum}% ≠ 100%)</strong>}</span>
          </div>
        )}
        {step === 7 && <div className="callout info">Simulação de carga exige LAB externo (PENDING_EXTERNAL_LAB). Nenhuma medição foi feita; nenhum número é inventado.</div>}
        {step === 8 && (
          <div className="col">
            <Tooltip text={`${t.applyNotAuthorized} QoS: PENDING_EXTERNAL_LAB.`}>
              <button type="button" className="btn primary" disabled>Aplicar</button>
            </Tooltip>
            <span className="small muted">Infra prevista: HTB + fq_codel (clsact/IFB quando apropriado). Nada é criado no host.</span>
          </div>
        )}
        <div className="row" style={{ marginTop: 16 }}>
          {step > 0 && <Button onClick={() => setStep(step - 1)}>Voltar</Button>}
          {step < STEPS.length - 1 && <Button variant="primary" onClick={() => setStep(step + 1)} disabled={step === 0 && !iface} disabledReason="Escolha a interface">Avançar</Button>}
        </div>
      </Card>
    </div>
  );
}
