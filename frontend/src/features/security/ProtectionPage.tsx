import { PageHeader } from '../../components/PageHeader';
import { Badge, Card, StatusBadge } from '../../design-system';

const STATES: [string, string][] = [
  ['NORMAL', 'Tráfego dentro do perfil histórico.'],
  ['ELEVATED', 'Volume acima do normal, sem sinal de abuso.'],
  ['SUSPICIOUS', 'Padrões anômalos (scan, SYN sem ACK, inválidos).'],
  ['UNDER_ATTACK', 'Ataque confirmado por múltiplos sinais.'],
  ['MITIGATING', 'Contramedidas locais ativas (futuro, gate XDP_PROTECTION).'],
  ['DEGRADED', 'Proteção ativa mas com perda de capacidade.'],
  ['SATURATED', 'Capacidade local esgotada.'],
];

export default function ProtectionPage() {
  return (
    <div className="page">
      <PageHeader title="Proteção" source="OBSERVED" gate="XDP_PROTECTION" subtitle="Proteção local dentro da capacidade do appliance. O produto não é um scrubbing center." />
      <div className="callout info" style={{ marginBottom: 16 }}>
        Detecção e mitigação (SYN/UDP/ICMP flood, scans, conntrack exhaustion, spoofing) dependem de qualificação em <strong>LAB externo</strong>: <Badge tone="unknown">PENDING_EXTERNAL_LAB</Badge>.
        Nenhum estado abaixo é exibido como ativo sem medição real.
      </div>
      <div className="grid cols-3">
        {STATES.map(([s, d]) => (
          <Card key={s} title={<StatusBadge status={s} />}>
            <p className="small">{d}</p>
          </Card>
        ))}
      </div>
      <Card title="Quando o link satura antes da NIC" style={{ marginTop: 16 }}>
        <p><StatusBadge status="CRITICAL" label="LOCAL MITIGATION INSUFFICIENT" /> → <Badge tone="warn">UPSTREAM MITIGATION REQUIRED</Badge></p>
        <p className="small muted">Se o volume excede a capacidade física do circuito, nenhum filtro local resolve: é preciso mitigação no provedor (scrubbing/blackhole remoto).</p>
      </Card>
    </div>
  );
}
