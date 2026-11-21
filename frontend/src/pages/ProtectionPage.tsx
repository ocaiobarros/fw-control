import { Card, HelpBox, Notice, PageHeader, StateBadge } from '../components/ui';

const STATES: { state: string; meaning: string; posture: string }[] = [
  { state: 'NORMAL', meaning: 'Tráfego dentro do perfil aprendido.', posture: 'Somente observação e baseline.' },
  { state: 'ELEVATED', meaning: 'Volume ou taxa de novas conexões acima do esperado, sem padrão hostil claro.', posture: 'Amostragem aumentada; alerta informativo.' },
  { state: 'SUSPICIOUS', meaning: 'Padrões compatíveis com varredura, abuso ou ataque em formação.', posture: 'Correlação com inteligência; alerta ao analista.' },
  { state: 'UNDER_ATTACK', meaning: 'Ataque confirmado por múltiplos sinais (ex.: SYN flood, amplificação UDP).', posture: 'Plano de mitigação proposto para aprovação.' },
  { state: 'MITIGATING', meaning: 'Mitigação local ativa (apenas em LAB nesta fase).', posture: 'Monitorar eficácia e efeitos colaterais.' },
  { state: 'DEGRADED', meaning: 'A própria proteção perdeu capacidade (telemetria com GAP, breaker em SHED).', posture: 'Decisões marcadas como incertas.' },
  { state: 'SATURATED', meaning: 'O enlace ou o host está no limite físico: descartar localmente já não alivia o circuito.', posture: 'Escalar para mitigação upstream.' },
];

export function ProtectionPage() {
  return (
    <div className="page">
      <PageHeader title="Proteção" />
      <Notice tone="warn">
        Página informativa. Os testes e a mitigação ativa estão em <strong>PENDING_EXTERNAL_LAB</strong>; nenhuma ação de
        proteção é executada no firewall de produção (<strong>ADOPTION_NOT_AUTHORIZED</strong>). Estado atual: sem dados.
      </Notice>
      <Card title="Estados de proteção">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Estado</th>
                <th scope="col">Significado</th>
                <th scope="col">Postura</th>
              </tr>
            </thead>
            <tbody>
              {STATES.map((s) => (
                <tr key={s.state}>
                  <td>
                    <StateBadge state={s.state} />
                  </td>
                  <td>{s.meaning}</td>
                  <td>{s.posture}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <HelpBox title="LOCAL MITIGATION INSUFFICIENT → UPSTREAM MITIGATION REQUIRED">
        <p>
          Um firewall só descarta pacotes <em>depois</em> que eles atravessaram o circuito de acesso. Se um ataque
          volumétrico ocupa toda a banda contratada, filtrar localmente não devolve capacidade: o enlace continua saturado
          e o tráfego legítimo segue perdido antes de chegar ao firewall.
        </p>
        <p>
          Nesse cenário o produto classifica a situação como <strong>LOCAL MITIGATION INSUFFICIENT</strong> e recomenda{' '}
          <strong>UPSTREAM MITIGATION REQUIRED</strong>: acionar o provedor de trânsito ou serviço de scrubbing (blackhole
          seletivo, FlowSpec, desvio para centro de limpeza) com as evidências coletadas (origens, protocolos, taxas).
        </p>
      </HelpBox>
    </div>
  );
}
