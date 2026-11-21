import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useConfig } from '../../api/config';
import type { FirewallPolicy } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { useCandidate } from '../../candidate/CandidateContext';
import { NeedCandidate } from '../../candidate/ConfigSelector';
import { DependencyDialog } from '../../candidate/DependencyDialog';
import { findingBadges } from '../../candidate/FindingsList';
import { nameOf } from '../../candidate/refs';
import { SortableList } from '../../candidate/SortableList';
import { useCandidateAction } from '../../candidate/useCandidateAction';
import { PolicyCard } from '../../components/Cards';
import { Badge, Button, Drawer, EmptyState, Input, Switch } from '../../design-system';
import { t } from '../../i18n';
import { RuleBuilder } from './RuleBuilder';

const TONE: Record<string, 'ok' | 'crit' | 'warn' | 'info'> = { ACCEPT: 'ok', DROP: 'crit', REJECT: 'crit', LOG: 'info', RATE_LIMIT: 'warn' };

export function PolicyList({ openNew, query }: { openNew: boolean; query: string }) {
  const { doc, configId, add, update, remove, reorder } = useCandidate();
  const cfg = useConfig(configId);
  const { can } = useAuth();
  const { run, deps, clearDeps } = useCandidateAction();
  const [editing, setEditing] = useState<FirewallPolicy | null | 'new'>(null);
  const [cards, setCards] = useState(false);
  const [q, setQ] = useState(query);
  useEffect(() => {
    if (openNew && configId) setEditing('new');
  }, [openNew, configId]);
  const report = cfg.data?.validation;
  const items = useMemo(() => doc?.policies ?? [], [doc]);
  if (!configId || !doc) return <NeedCandidate />;
  const writable = can('policy.write');
  const names = (id: string) => nameOf(doc, id);
  const visible = q ? items.filter((p) => `${p.name} ${p.description} ${p.tags.join(' ')}`.toLowerCase().includes(q.toLowerCase())) : items;
  const save = async (payload: Record<string, unknown> | null) => {
    if (!payload) return setEditing(null);
    const ok = editing === 'new' ? await run('Nova regra', () => add('policies', payload)) : editing ? await run('Editar regra', () => update('policies', editing.id, payload)) : false;
    if (ok) setEditing(null);
    return undefined;
  };
  return (
    <div className="col">
      <div className="row">
        <Input aria-label="Filtrar regras" placeholder="Filtrar regras…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Switch label="Modo cards" checked={cards} onChange={(e) => setCards(e.target.checked)} />
        <span className="spacer" />
        <Button variant="primary" onClick={() => setEditing('new')} disabled={!writable} disabledReason="Requer policy.write">+ Regra</Button>
      </div>
      <details className="callout info small"><summary>DROP × REJECT</summary>{t.dropVsReject}</details>
      {!report && items.length > 0 && <div className="small muted">Valide o candidato (barra inferior → Revisar) para ver SHADOWED/DUPLICATE por regra.</div>}
      {items.length === 0 ? (
        <EmptyState title="Nenhuma regra no candidato." action={writable ? <Button onClick={() => setEditing('new')}>+ Regra</Button> : undefined} />
      ) : cards ? (
        <div className="grid cols-3">{visible.map((p) => <PolicyCard key={p.id} p={p} names={names} />)}</div>
      ) : q ? (
        <div className="col">{visible.map((p) => <Row key={p.id} p={p} i={items.indexOf(p)} names={names} badges={findingBadges(report, p.id)} onEdit={writable ? () => setEditing(p) : undefined} />)}</div>
      ) : (
        <SortableList
          items={items}
          disabled={!writable}
          disabledReason="Requer policy.write para reordenar"
          onCommit={(ids) => run('Reordenar regras', () => reorder('policies', ids))}
          render={(p, i, handle) => (
            <Row p={p} i={i} names={names} handle={handle} badges={findingBadges(report, p.id)} onEdit={writable ? () => setEditing(p) : undefined}
              onToggle={writable ? () => void run(p.enabled ? 'Desabilitar regra' : 'Habilitar regra', () => update('policies', p.id, { enabled: !p.enabled })) : undefined}
              onRemove={writable ? () => void run('Remover regra', () => remove('policies', p.id)) : undefined} />
          )}
        />
      )}
      <Drawer open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Nova regra' : 'Editar regra'}>
        {editing !== null && <RuleBuilder initial={editing === 'new' ? null : editing} doc={doc} done={(p) => void save(p)} />}
      </Drawer>
      <DependencyDialog deps={deps} onClose={clearDeps} />
    </div>
  );
}

function Row({ p, i, names, handle, badges, onEdit, onToggle, onRemove }: {
  p: FirewallPolicy; i: number; names: (id: string) => string; handle?: ReactNode; badges: ReactNode[];
  onEdit?: () => void; onToggle?: () => void; onRemove?: () => void;
}) {
  const any = (l: string[], f: (x: string) => string = (x) => x) => (l.length ? l.map(f).join(', ') : 'qualquer');
  return (
    <div className="sortable-row card" style={{ padding: 10, opacity: p.enabled ? 1 : 0.6 }}>
      {handle}
      <span className="muted mono" title="Número da regra (ordem de avaliação)">#{i + 1}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row" style={{ gap: 6 }}>
          <strong>{p.name}</strong>
          <Badge tone={TONE[p.action]}>{p.action}</Badge>
          {p.log && <Badge tone="info">log</Badge>}
          {p.qos_class && <Badge tone="neutral">QoS {p.qos_class}</Badge>}
          {!p.enabled && <Badge tone="unknown">desabilitada</Badge>}
          {badges}
          <Badge tone="unknown" title="Contadores por regra só existem para configuração aplicada; o candidato não foi aplicado">hits: sem dados</Badge>
        </div>
        <div className="small muted">
          {any(p.src_zones)} {p.src_addrs.length ? `[${p.src_addrs.map(names).join(', ')}]` : ''} → {any(p.dst_zones)} {p.dst_addrs.length ? `[${p.dst_addrs.map(names).join(', ')}]` : ''} · {any(p.services, names)}
        </div>
      </div>
      {onToggle && <Button size="sm" variant="ghost" onClick={onToggle}>{p.enabled ? 'Desabilitar' : 'Habilitar'}</Button>}
      {onEdit && <Button size="sm" onClick={onEdit}>Editar</Button>}
      {onRemove && <Button size="sm" variant="ghost" onClick={onRemove}>Remover</Button>}
    </div>
  );
}
