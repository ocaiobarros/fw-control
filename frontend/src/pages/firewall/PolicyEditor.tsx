import type { Item } from '../../candidate/CollectionEditor';
import { CollectionEditor } from '../../candidate/CollectionEditor';
import type { WorkspaceCtx } from '../../candidate/CandidateWorkspace';
import { Badge, Card, HelpBox, KeyValue, type Tone } from '../../components/ui';

const ACTION_TONE: Record<string, Tone> = {
  ACCEPT: 'ok',
  DROP: 'crit',
  REJECT: 'warn',
  LOG: 'info',
  RATE_LIMIT: 'accent',
};

export function ActionBadge({ action }: { action: string }) {
  return <Badge tone={ACTION_TONE[action] ?? 'neutral'}>{action}</Badge>;
}

export function PolicyEditor({ ctx }: { ctx: WorkspaceCtx }) {
  const s = ctx.doc?.settings;
  return (
    <>
      <HelpBox title="DROP ou REJECT?">
        <p>
          <strong>DROP</strong> descarta silenciosamente: a origem não recebe resposta e espera o timeout. Dificulta o
          reconhecimento da rede, mas deixa clientes legítimos esperando.
        </p>
        <p>
          <strong>REJECT</strong> responde com TCP RST ou ICMP "proibido administrativamente": falha rápida para o cliente,
          porém revela a existência do firewall.
        </p>
        <p className="muted small">
          LOG registra e continua avaliando (não é terminal). RATE_LIMIT aceita até a taxa definida e descarta o excedente.
        </p>
      </HelpBox>
      {s && (
        <Card title="Padrões da configuração candidata">
          <KeyValue
            rows={[
              ['Input (padrão)', <ActionBadge key="i" action={s.input_default} />],
              ['Forward (padrão)', <ActionBadge key="f" action={s.forward_default} />],
              ['Output (padrão)', <ActionBadge key="o" action={s.output_default} />],
              ['Descartar estado inválido', s.drop_invalid ? 'Sim' : 'Não'],
              ['ICMPv4/ICMPv6 essenciais', `${s.icmpv4_essentials ? 'Sim' : 'Não'} / ${s.icmpv6_essentials ? 'Sim (RFC 4890)' : 'Não'}`],
              ['Acessos de gerência declarados', String(s.management.length)],
            ]}
          />
        </Card>
      )}
      <CollectionEditor
        configId={ctx.configId}
        collection="policies"
        title="Políticas de firewall"
        reorderable
        numbered
        enabledToggle
        findings={ctx.findings}
        onChanged={ctx.changed}
        refreshKey={ctx.refreshKey}
        newItem={{
          enabled: true,
          src_zones: [],
          dst_zones: [],
          src_addrs: [],
          dst_addrs: [],
          services: [],
          action: 'ACCEPT',
          rate_limit: null,
          log: false,
          nat_behavior: '',
          qos_class: null,
          security_profile: null,
          description: '',
          tags: [],
        }}
        fields={[
          { key: 'name', label: 'Nome', type: 'text', required: true },
          { key: 'src_zones', label: 'Zonas de origem', type: 'multiselect', options: ctx.refs.zonesWithSelf },
          { key: 'dst_zones', label: 'Zonas de destino', type: 'multiselect', options: ctx.refs.zonesWithSelf },
          { key: 'src_addrs', label: 'Origem', type: 'multiselect', options: ctx.refs.addrs },
          { key: 'dst_addrs', label: 'Destino', type: 'multiselect', options: ctx.refs.addrs },
          { key: 'services', label: 'Serviços', type: 'multiselect', options: ctx.refs.services },
          {
            key: 'action',
            label: 'Ação',
            type: 'select',
            required: true,
            options: ['ACCEPT', 'DROP', 'REJECT', 'LOG', 'RATE_LIMIT'].map((a) => ({ value: a, label: a })),
            render: (it: Item) => <ActionBadge action={String(it.action)} />,
          },
          {
            key: 'rate_limit',
            label: 'Limite de taxa',
            type: 'ratelimit',
            showIf: (it) => it.action === 'RATE_LIMIT',
            hiddenValue: null,
            table: false,
          },
          { key: 'log', label: 'Registrar em log', type: 'bool' },
          {
            key: 'qos_class',
            label: 'Classe QoS',
            type: 'ref',
            options: [
              { value: 'PROTECTED', label: 'PROTECTED (reserva protegida)' },
              { value: 'NORMAL', label: 'NORMAL' },
              { value: 'CONSTRAINED', label: 'CONSTRAINED (teto restrito)' },
            ],
            table: false,
          },
          { key: 'security_profile', label: 'Perfil de segurança', type: 'text', nullable: true, table: false },
          { key: 'tags', label: 'Tags', type: 'list', table: false },
          { key: 'description', label: 'Descrição', type: 'textarea', table: false },
        ]}
      />
    </>
  );
}
