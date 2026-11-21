import { useState } from 'react';
import type { LinkGroup, QualityProfile, WanLink } from '../../api/types';
import { CandidateWorkspace, type WorkspaceCtx } from '../../candidate/CandidateWorkspace';
import { CollectionEditor } from '../../candidate/CollectionEditor';
import { fmtNum, has } from '../../format';
import { Badge, Card, Empty, PageHeader, StateBadge } from '../../components/ui';
import { FlowsNotice, NotMeasured, capacity, metric, rankingByLink, toOptions, useCollection, useInterfaceOptions, useRanking } from './common';
import { WanWizard } from './WanWizard';

function WanCards({ ctx, onAdd }: { ctx: WorkspaceCtx; onAdd: () => void }) {
  const { items: links, state } = useCollection<WanLink>(ctx.configId, 'wan_links', ctx.refreshKey);
  const ranking = useRanking(ctx.configId);
  const r = ranking.data;
  const byLink = rankingByLink(r);
  const measured = Boolean(r?.measured);
  return (
    <>
      <NotMeasured ranking={r} />
      {state.data !== undefined && links.length === 0 ? (
        <Empty>
          Nenhum link de Internet nesta versão candidata.{' '}
          <button type="button" className="btn btn-primary btn-small" onClick={onAdd}>
            + Adicionar Link
          </button>
        </Empty>
      ) : (
        <div className="cards">
          {links.map((l) => {
            const q = byLink.get(l.id);
            return (
              <article key={l.id} className="link-card" aria-label={`Link ${l.name}`}>
                <header>
                  <h3>{l.name}</h3>
                  {l.role && <Badge tone={l.role === 'BACKUP' ? 'neutral' : 'info'}>{l.role}</Badge>}
                </header>
                <p className="muted small">
                  {l.provider ?? 'provedor não informado'} · {l.interface} · {l.addressing}
                </p>
                <dl className="link-metrics">
                  <div>
                    <dt>Status</dt>
                    <dd>{measured ? <StateBadge state={q?.state ?? null} /> : <span className="nodata">sem medição</span>}</dd>
                  </div>
                  <div>
                    <dt>Qualidade</dt>
                    <dd>{measured && q && has(q.score) ? fmtNum(Math.round(q.score)) : <span className="nodata">{measured ? 'sem dados' : 'sem medição'}</span>}</dd>
                  </div>
                  <div>
                    <dt>Latência</dt>
                    <dd>{metric(measured, q?.latency_ms, 'ms')}</dd>
                  </div>
                  <div>
                    <dt>Perda</dt>
                    <dd>{metric(measured, q?.loss_pct, '%', 2)}</dd>
                  </div>
                  <div>
                    <dt>Jitter</dt>
                    <dd>{metric(measured, q?.jitter_ms, 'ms')}</dd>
                  </div>
                  <div>
                    <dt>Capacidade</dt>
                    <dd>
                      {capacity(l.bandwidth_down_mbps)} ↓ / {capacity(l.bandwidth_up_mbps)} ↑
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

function WanBody({ ctx }: { ctx: WorkspaceCtx }) {
  const [wizard, setWizard] = useState(false);
  const ifaces = useInterfaceOptions();
  const profiles = useCollection<QualityProfile>(ctx.configId, 'quality_profiles', ctx.refreshKey).items;
  const groups = useCollection<LinkGroup>(ctx.configId, 'link_groups', ctx.refreshKey).items;
  return (
    <>
      <FlowsNotice />
      <Card
        title="Links de Internet"
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setWizard(true)}>
            + Adicionar Link
          </button>
        }
      >
        <WanCards ctx={ctx} onAdd={() => setWizard(true)} />
      </Card>
      <CollectionEditor
        configId={ctx.configId}
        collection="wan_links"
        title="Edição dos links (candidato)"
        addLabel="+ Adicionar Link"
        onAdd={() => setWizard(true)}
        findings={ctx.findings}
        onChanged={ctx.changed}
        refreshKey={ctx.refreshKey}
        fields={[
          { key: 'name', label: 'Nome', type: 'text', required: true },
          { key: 'interface', label: 'Interface', type: 'select', required: true, options: ifaces },
          {
            key: 'addressing',
            label: 'Endereçamento',
            type: 'select',
            required: true,
            options: ['DHCP', 'STATIC', 'PPPOE', 'IPV6', 'DUAL_STACK'].map((v) => ({ value: v, label: v })),
          },
          { key: 'ipv4_cidr', label: 'IPv4 (CIDR)', type: 'text', nullable: true, table: false },
          { key: 'gateway4', label: 'Gateway IPv4', type: 'text', nullable: true, table: false },
          { key: 'ipv6_cidr', label: 'IPv6 (CIDR)', type: 'text', nullable: true, table: false },
          { key: 'gateway6', label: 'Gateway IPv6', type: 'text', nullable: true, table: false },
          { key: 'routed_blocks', label: 'Blocos roteados', type: 'list', table: false },
          { key: 'provider', label: 'Provedor', type: 'text', nullable: true },
          { key: 'bandwidth_down_mbps', label: 'Download (Mb/s)', type: 'number', min: 1 },
          { key: 'bandwidth_up_mbps', label: 'Upload (Mb/s)', type: 'number', min: 1 },
          { key: 'cost', label: 'Custo', type: 'number', min: 0, table: false },
          { key: 'mtu', label: 'MTU', type: 'number', min: 576, max: 9216, table: false },
          {
            key: 'mss_mode',
            label: 'MSS',
            type: 'select',
            options: [
              { value: 'AUTO', label: 'Auto' },
              { value: 'DISABLED', label: 'Desabilitado' },
              { value: 'CUSTOM', label: 'Personalizado' },
            ],
            table: false,
          },
          { key: 'mss_value', label: 'MSS (bytes)', type: 'number', showIf: (it) => it.mss_mode === 'CUSTOM', hiddenValue: null, table: false },
          { key: 'quality_profile', label: 'Perfil de qualidade', type: 'ref', options: toOptions(profiles), table: false },
          { key: 'link_group', label: 'Grupo', type: 'ref', options: toOptions(groups) },
          {
            key: 'role',
            label: 'Papel',
            type: 'select',
            options: [
              { value: 'PRIMARY', label: 'Primário' },
              { value: 'BACKUP', label: 'Backup' },
              { value: 'ACTIVE', label: 'Ativo' },
            ],
          },
        ]}
      />
      {wizard && (
        <WanWizard
          configId={ctx.configId}
          onClose={() => setWizard(false)}
          onSaved={() => {
            setWizard(false);
            ctx.changed();
          }}
        />
      )}
    </>
  );
}

export function WanLinksPage() {
  return (
    <div className="page">
      <PageHeader title="Links de Internet" source="CANDIDATE" />
      <CandidateWorkspace network>{(ctx) => <WanBody ctx={ctx} />}</CandidateWorkspace>
    </div>
  );
}
