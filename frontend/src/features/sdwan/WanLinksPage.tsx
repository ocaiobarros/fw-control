import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useRanking } from '../../api/config';
import { useInterfaces } from '../../api/observed';
import type { WanLink } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { useCandidate } from '../../candidate/CandidateContext';
import { NeedCandidate } from '../../candidate/ConfigSelector';
import { DependencyDialog } from '../../candidate/DependencyDialog';
import { SortableList } from '../../candidate/SortableList';
import { useCandidateAction } from '../../candidate/useCandidateAction';
import { WanCard } from '../../components/Cards';
import { PageHeader } from '../../components/PageHeader';
import { Button, Drawer, EmptyState, Select } from '../../design-system';
import { t } from '../../i18n';
import { WanWizard } from './WanWizard';

export default function WanLinksPage() {
  const [sp] = useSearchParams();
  const { doc, configId, add, update, remove } = useCandidate();
  const { can } = useAuth();
  const ifs = useInterfaces();
  const ranking = useRanking(configId, 'WEB');
  const { run, deps, clearDeps } = useCandidateAction();
  const [editing, setEditing] = useState<WanLink | null | 'new'>(null);
  const [groupId, setGroupId] = useState<string>('');
  useEffect(() => {
    if (sp.get('novo') && configId) setEditing('new');
  }, [sp, configId]);
  const rankBy = useMemo(() => new Map((ranking.data?.items ?? []).map((r) => [r.link_id, r])), [ranking.data]);
  if (!configId || !doc) return <div className="page"><PageHeader title="Links de Internet" source="CANDIDATE" gate="WAN_LINK_MANAGEMENT" /><NeedCandidate /></div>;
  const writable = can('network.write');
  const group = doc.link_groups.find((g) => g.id === groupId);
  const byId = new Map(doc.wan_links.map((l) => [l.id, l]));
  const ordered = group ? group.members.map((m) => byId.get(m)).filter((x): x is WanLink => !!x) : doc.wan_links;
  const save = async (p: Record<string, unknown> | null) => {
    if (!p) return setEditing(null);
    const ok = editing === 'new' ? await run('Adicionar link', () => add('wan_links', p)) : editing ? await run('Editar link', () => update('wan_links', editing.id, p)) : false;
    if (ok) setEditing(null);
    return undefined;
  };
  return (
    <div className="page">
      <PageHeader
        title="Links de Internet"
        source="CANDIDATE"
        gate="WAN_LINK_MANAGEMENT"
        subtitle="WANs como objetos: endereçamento, capacidade, custo, health checks e grupos. Nada é aplicado ao host."
        actions={<Button variant="primary" onClick={() => setEditing('new')} disabled={!writable} disabledReason="Requer network.write">+ Adicionar Link</Button>}
      />
      {ranking.data && !ranking.data.measured && <div className="callout info small" style={{ marginBottom: 12 }}>{t.notMeasured}</div>}
      {doc.wan_links.length === 0 ? (
        <EmptyState title="Nenhum link de Internet no candidato." action={<Button onClick={() => setEditing('new')} disabled={!writable}>+ Adicionar Link</Button>}>
          Um segundo link permite failover; o wizard guia em 8 passos.
        </EmptyState>
      ) : (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <Select aria-label="Ordem por grupo" value={groupId} onChange={(e) => setGroupId(e.target.value)} placeholder="Todos os links (ordem do candidato)"
              options={doc.link_groups.map((g) => ({ value: g.id, label: `${g.name} · ${g.kind} · ${g.mode}` }))} />
          </div>
          {group ? (
            <SortableList
              items={ordered.map((l) => ({ ...l }))}
              disabled={!writable || group.mode === 'DYNAMIC_QUALITY'}
              disabledReason={group.mode === 'DYNAMIC_QUALITY' ? 'Grupo em DYNAMIC_QUALITY: a ordem vem do ranking de qualidade; arrastar não teria efeito.' : 'Requer network.write'}
              onCommit={(ids) => run('Prioridade de links', () => update('link_groups', group.id, { members: ids }))}
              render={(l, _i, handle) => <WanCard link={l} rank={rankBy.get(l.id)} handle={handle} onOpen={() => setEditing(l)} />}
            />
          ) : (
            <div className="grid cols-2">
              {ordered.map((l) => (
                <div key={l.id} className="col" style={{ gap: 4 }}>
                  <WanCard link={l} rank={rankBy.get(l.id)} onOpen={writable ? () => setEditing(l) : undefined} />
                  {writable && <Button size="sm" variant="ghost" onClick={() => void run('Remover link', () => remove('wan_links', l.id))}>Remover {l.name}</Button>}
                </div>
              ))}
            </div>
          )}
          <p className="small muted" style={{ marginTop: 12 }}>{t.failoverNote}</p>
        </>
      )}
      <Drawer open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? '+ Adicionar Link' : 'Editar link'}>
        {editing !== null && <WanWizard doc={doc} interfaces={ifs.data?.items ?? []} initial={editing === 'new' ? null : editing} done={(p) => void save(p)} />}
      </Drawer>
      <DependencyDialog deps={deps} onClose={clearDeps} />
    </div>
  );
}
