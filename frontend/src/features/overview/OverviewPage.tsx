import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { SortableList } from '../../candidate/SortableList';
import { PageHeader } from '../../components/PageHeader';
import { Button, Card, Modal } from '../../design-system';
import { load, save } from '../../lib/storage';
import { WIDGETS, Widget, type WidgetId } from './widgets';

/** Customizable dashboard: drag widgets, layout saved per user (§427). Layout ≠ configuration. */
export default function OverviewPage() {
  const { user, can } = useAuth();
  const nav = useNavigate();
  const key = `dash.${user?.username ?? 'anon'}`;
  const allowed = useMemo(() => WIDGETS.filter((w) => can(w.perm)), [can]);
  const [order, setOrder] = useState<WidgetId[]>(() => load<WidgetId[]>(key, allowed.map((w) => w.id)));
  const [editing, setEditing] = useState(false);
  const visible = order.map((id) => allowed.find((w) => w.id === id)).filter((w): w is (typeof WIDGETS)[number] => !!w);
  const persist = (ids: WidgetId[]) => {
    setOrder(ids);
    save(key, ids);
  };
  return (
    <div className="page">
      <PageHeader
        title="Visão Geral"
        source="OBSERVED"
        subtitle="Estado real do firewall (somente leitura) com atualização limitada e agregada."
        actions={<Button size="sm" onClick={() => setEditing(true)}>Personalizar painel</Button>}
      />
      <div className="row" style={{ marginBottom: 16 }} aria-label="Ações rápidas">
        <Button size="sm" onClick={() => nav('/rede/links?novo=1')}>+ Link</Button>
        <Button size="sm" onClick={() => nav('/rede/vlans?novo=1')}>+ VLAN</Button>
        <Button size="sm" onClick={() => nav('/firewall?novo=1')}>+ Regra</Button>
        <Button size="sm" onClick={() => nav('/vpn')}>VPN (dry-run)</Button>
        <Button size="sm" onClick={() => nav('/firewall?aba=explicar')}>Simular tráfego</Button>
        <Button size="sm" onClick={() => nav('/incidentes')}>Ver incidentes</Button>
      </div>
      <div className="grid cols-3">
        {visible.map((w) => (
          <Card key={w.id} title={w.title}>
            <Widget id={w.id} />
          </Card>
        ))}
      </div>
      <Modal open={editing} onClose={() => setEditing(false)} title="Personalizar painel" footer={<Button onClick={() => setEditing(false)}>Concluir</Button>}>
        <p className="small muted">Arraste para ordenar; desmarque para ocultar. O layout é salvo só neste navegador e não altera o firewall.</p>
        <SortableList
          mode="layout"
          items={[...order.map((id) => allowed.find((w) => w.id === id)).filter((w): w is (typeof WIDGETS)[number] => !!w), ...allowed.filter((w) => !order.includes(w.id))].map((w) => ({ id: w.id, name: w.title }))}
          onCommit={async (ids) => persist((ids as WidgetId[]).filter((i) => order.includes(i)))}
          render={(it, _i, handle) => (
            <div className="sortable-row card" style={{ padding: 8 }}>
              {handle}
              <label className="check">
                <input
                  type="checkbox"
                  checked={order.includes(it.id as WidgetId)}
                  onChange={(e) => persist(e.target.checked ? [...order, it.id as WidgetId] : order.filter((x) => x !== it.id))}
                />
                {it.name}
              </label>
            </div>
          )}
        />
      </Modal>
    </div>
  );
}
