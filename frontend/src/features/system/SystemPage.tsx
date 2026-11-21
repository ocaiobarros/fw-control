import { useState } from 'react';
import { useLabStatus, useResources, useSystemInfo } from '../../api/system';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Card, DataTable, MetricCard, QueryView, Select, StatusBadge, Switch } from '../../design-system';
import { bytes } from '../../lib/format';
import { load, save } from '../../lib/storage';
import { useTheme, type ThemeMode } from '../../lib/theme';

export default function SystemPage() {
  const info = useSystemInfo();
  const res = useResources();
  const { can } = useAuth();
  const lab = useLabStatus(can('lab.read'));
  const { mode, setMode } = useTheme();
  const [anim, setAnim] = useState(!load<boolean>('animations.off', false));
  return (
    <div className="page">
      <PageHeader title="Sistema" subtitle="Gates de adoção, recursos, circuit breakers, LAB e preferências." />
      <div className="grid cols-2">
        <Card title="Gates de adoção (independentes)">
          <QueryView q={info} what="ler gates">
            {(d) => (
              <DataTable
                rows={[...Object.entries(d.gates), ...Object.entries(d.networking_gates)]}
                rowKey={([k]) => k}
                columns={[
                  { key: 'g', header: 'Gate', render: ([k]) => <code>{k}</code> },
                  { key: 's', header: 'Estado', render: ([, v]) => (v ? <Badge tone="ok">AUTORIZADO</Badge> : <Badge tone="neutral">NOT AUTHORIZED</Badge>) },
                ]}
              />
            )}
          </QueryView>
          {info.data && <p className="small muted">{info.data.product} {info.data.version} · {info.data.mode} · {info.data.gate} · {info.data.licensing}</p>}
        </Card>
        <Card title="Recursos e circuit breakers">
          <QueryView q={res} what="ler recursos">
            {(r) => (
              <div className="col">
                <div className="grid cols-2">
                  <MetricCard label="Load (1/5/15)" value={r.load.map((x) => x.toFixed(2)).join(' / ')} sub={`${r.cpus ?? '?'} CPUs`} />
                  <MetricCard label="RAM disponível" value={bytes(r.mem.available)} sub={`de ${bytes(r.mem.total)}`} />
                  <MetricCard label="Disco livre" value={bytes(r.disk.free)} sub={`reserva ${bytes(r.disk.reserve_bytes)}`} badge={<StatusBadge status={r.disk.within_reserve ? 'OK' : 'DEGRADED'} />} />
                  <MetricCard label="Conntrack" value={r.conntrack ? `${r.conntrack.count} / ${r.conntrack.max}` : 'sem dados'} />
                </div>
                <div className="row">
                  {Object.entries(r.breakers).map(([k, v]) => <Badge key={k} tone={v === 'ON' ? 'ok' : 'warn'}>{k}: {v}</Badge>)}
                </div>
                <p className="small muted">Prioridade: DATA PLANE › PROTEÇÃO › CONTROL PLANE › TELEMETRIA ESSENCIAL › ANALYTICS › ENRIQUECIMENTO DE UI.</p>
              </div>
            )}
          </QueryView>
        </Card>
        {can('lab.read') && (
          <Card title="LAB">
            <QueryView q={lab} what="ler LAB">
              {(l) => (
                <div className="col small">
                  <StatusBadge status={l.available ? 'OK' : 'BLOCKED'} label={l.available ? 'LAB disponível' : 'LAB indisponível'} />
                  <span>{l.reason}</span>
                  {l.missing_modules.length > 0 && <span>Módulos ausentes: {l.missing_modules.join(', ')}</span>}
                  <ul>{l.hard_stops.map((h) => <li key={h}>{h}</li>)}</ul>
                  <span className="muted">{l.external_lab}</span>
                </div>
              )}
            </QueryView>
          </Card>
        )}
        <Card title="Preferências (neste navegador)">
          <div className="col">
            <Select label="Tema" value={mode} onChange={(e) => setMode(e.target.value as ThemeMode)} options={[{ value: 'SYSTEM', label: 'Sistema' }, { value: 'LIGHT', label: 'Claro' }, { value: 'DARK', label: 'Escuro' }]} />
            <Switch label="Animações" checked={anim} onChange={(e) => { setAnim(e.target.checked); save('animations.off', !e.target.checked); window.location.reload(); }} />
            <p className="small muted">Nenhuma funcionalidade depende de animação; prefers-reduced-motion do sistema é sempre respeitado.</p>
          </div>
        </Card>
      </div>
    </div>
  );
}
