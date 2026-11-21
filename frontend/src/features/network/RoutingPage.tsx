import { useState } from 'react';
import { useObservedRoutes } from '../../api/observed';
import type { Route } from '../../api/types';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Button, Card, DataTable, Input, QueryView, Select, Tabs } from '../../design-system';
import { isCidr, isIp } from '../../lib/net';

export default function RoutingPage() {
  const [tab, setTab] = useState('obs');
  const [family, setFamily] = useState('');
  const routes = useObservedRoutes();
  return (
    <div className="page">
      <PageHeader title="Roteamento" source="BOTH" gate="STATIC_ROUTING" subtitle="Rotas conectadas, estáticas, default e tabelas. Rotas de FRR/DHCP/Tailscale nunca são sobrescritas." />
      <Tabs tabs={[{ id: 'obs', label: 'Observado' }, { id: 'cand', label: 'Candidato' }]} active={tab} onChange={setTab}>
        {tab === 'obs' ? (
          <QueryView q={routes} what="ler rotas">
            {(d) => (
              <div className="col">
                <Select aria-label="Família" value={family} onChange={(e) => setFamily(e.target.value)} options={[{ value: '4', label: 'IPv4' }, { value: '6', label: 'IPv6' }]} placeholder="IPv4 + IPv6" />
                <DataTable
                  rows={d.items.filter((r) => !family || String(r.family) === family)}
                  rowKey={(r, i) => `${r.table}-${r.dst}-${r.dev}-${i}`}
                  columns={[
                    { key: 'f', header: 'Fam.', render: (r) => `IPv${r.family}` },
                    { key: 't', header: 'Tabela', render: (r) => <Badge tone={String(r.table) === 'main' ? 'neutral' : 'info'}>{String(r.table)}</Badge> },
                    { key: 'd', header: 'Destino', render: (r) => <code>{r.dst}</code> },
                    { key: 'g', header: 'Gateway', render: (r) => r.gateway ?? 'link' },
                    { key: 'v', header: 'Interface', render: (r) => r.dev ?? '—' },
                    { key: 'p', header: 'Origem', render: (r) => r.proto ?? 'kernel' },
                    { key: 'm', header: 'Métrica', render: (r) => r.metric ?? '—' },
                  ]}
                />
              </div>
            )}
          </QueryView>
        ) : (
          <Card>
            <CollectionPanel<Route & { name?: string }>
              collection="routes"
              noun="rota"
              columns={[
                { key: 'd', header: 'Destino', render: (r) => <code>{r.dst}</code> },
                { key: 'g', header: 'Gateway', render: (r) => r.gateway ?? 'link' },
                { key: 'v', header: 'Interface', render: (r) => r.dev ?? '—' },
                { key: 't', header: 'Tabela', render: (r) => r.table },
                { key: 'm', header: 'Métrica', render: (r) => r.metric },
              ]}
              form={(init, done) => <RouteForm initial={init} done={done} />}
            />
          </Card>
        )}
      </Tabs>
    </div>
  );
}

function RouteForm({ initial, done }: { initial: Route | null; done: (p: Record<string, unknown> | null) => void }) {
  const [dst, setDst] = useState(initial?.dst ?? '');
  const [gateway, setGw] = useState(initial?.gateway ?? '');
  const [dev, setDev] = useState(initial?.dev ?? '');
  const [table, setTable] = useState(initial?.table ?? 'main');
  const [metric, setMetric] = useState(initial?.metric ?? 0);
  const dstErr = dst && dst !== 'default' && !isCidr(dst) && !isIp(dst) ? 'Use "default" ou prefixo (ex.: 10.0.0.0/8)' : undefined;
  const gwErr = gateway && !isIp(gateway) ? 'Gateway inválido' : undefined;
  return (
    <div className="col">
      <Input label="Destino" value={dst} onChange={(e) => setDst(e.target.value.trim())} error={dstErr} placeholder="default ou 10.0.0.0/8" />
      <Input label="Gateway (opcional)" value={gateway} onChange={(e) => setGw(e.target.value.trim())} error={gwErr} />
      <Input label="Interface (opcional)" value={dev} onChange={(e) => setDev(e.target.value.trim())} />
      <Input label="Tabela" value={table} onChange={(e) => setTable(e.target.value.trim())} hint="O backend resolve IDs Linux; evite colidir com tabelas existentes (ex.: 52 = Tailscale)." />
      <Input label="Métrica" type="number" value={metric} onChange={(e) => setMetric(Number(e.target.value))} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button variant="primary" disabled={!dst || !!dstErr || !!gwErr} disabledReason="Corrija os campos" onClick={() => done({ dst, gateway: gateway || null, dev: dev || null, table, metric })}>
          Salvar no candidato
        </Button>
      </div>
    </div>
  );
}
