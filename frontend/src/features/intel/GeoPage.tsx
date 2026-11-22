import { useState } from 'react';
import { motion } from 'motion/react';
import { useGeo } from '../../api/observed';
import type { GeoRow } from '../../api/types';
import { PageHeader } from '../../components/PageHeader';
import { DataTable, EmptyState, QueryView, Tabs } from '../../design-system';
import { ctBytes, num } from '../../lib/format';
import { useReducedMotionPref } from '../../lib/useReducedMotion';
import { t } from '../../i18n';
import { COUNTRY_CENTROIDS } from './countryCentroids';

type Mode = 'TOTAL' | 'ALLOW' | 'BLOCK' | 'THREAT';
const val = (r: GeoRow, m: Mode): number | null => (m === 'TOTAL' ? r.sessions : m === 'ALLOW' ? r.allow ?? null : m === 'BLOCK' ? r.block ?? null : r.threat ?? null);

export default function GeoPage() {
  const q = useGeo();
  const [mode, setMode] = useState<Mode>('TOTAL');
  const reduced = useReducedMotionPref();
  return (
    <div className="page">
      <PageHeader title="Geo" source="OBSERVED" subtitle={t.geoApprox} />
      <Tabs tabs={(['TOTAL', 'ALLOW', 'BLOCK', 'THREAT'] as Mode[]).map((m) => ({ id: m, label: m }))} active={mode} onChange={(m) => setMode(m as Mode)}>
        <QueryView q={q} what="ler Geo">
          {(d) => {
            if (d.dataset === 'AUSENTE') return <EmptyState title="Dataset geográfico ausente">Sem dataset não há como inferir país. Ausência de dado ≠ zero.</EmptyState>;
            const rows = d.items.map((r) => ({ r, v: val(r, mode) }));
            if (rows.every((x) => x.v === null)) return <EmptyState title={`Modo ${mode}: sem dados`}>A API não fornece esta dimensão ainda; nada é exibido como zero.</EmptyState>;
            const max = Math.max(1, ...rows.map((x) => x.v ?? 0));
            return (
              <div className="col">
                <svg viewBox="-180 -90 360 180" role="img" aria-label={`Mapa aproximado: ${mode}`} style={{ width: '100%', background: 'var(--bg-sunken)', borderRadius: 12 }}>
                  {rows.map(({ r, v }) => {
                    const c = COUNTRY_CENTROIDS[r.country];
                    if (!c || v === null) return null;
                    const rad = 1.5 + (8 * v) / max;
                    return (
                      <motion.circle key={r.country} cx={c.lon} cy={-c.lat} r={rad} fill={mode === 'BLOCK' || mode === 'THREAT' ? 'var(--crit)' : 'var(--chart-1)'} fillOpacity={0.55}
                        initial={reduced ? false : { r: 0 }} animate={{ r: rad }}>
                        <title>{`${c.name}: ${num(v)}`}</title>
                      </motion.circle>
                    );
                  })}
                </svg>
                <DataTable rows={rows.filter((x) => x.v !== null)} rowKey={(x) => x.r.country} columns={[
                  { key: 'c', header: 'País (aprox.)', render: (x) => COUNTRY_CENTROIDS[x.r.country]?.name ?? x.r.country },
                  { key: 'v', header: mode, render: (x) => num(x.v) },
                  { key: 'b', header: 'Bytes', render: (x) => ctBytes(x.r.bytes) },
                ]} />
              </div>
            );
          }}
        </QueryView>
      </Tabs>
    </div>
  );
}
