import { useState } from 'react';
import type { GeoItem, IntelGeo, Nullable } from '../api/types';
import { useApi } from '../hooks/useApi';
import { COUNTRY_CENTROIDS } from '../data/countryCentroids';
import { fmtBytes, fmtNum, has } from '../format';
import { AsyncView, Notice, PageHeader, Val } from '../components/ui';

type Mode = 'TOTAL' | 'ALLOW' | 'BLOCK' | 'THREAT';
const MODES: { id: Mode; label: string }[] = [
  { id: 'TOTAL', label: 'Total' },
  { id: 'ALLOW', label: 'Permitido' },
  { id: 'BLOCK', label: 'Bloqueado' },
  { id: 'THREAT', label: 'Ameaça' },
];

const W = 720;
const H = 360;
const MODE_COLOR: Record<Mode, string> = {
  TOTAL: 'var(--series-1)',
  ALLOW: 'var(--ok)',
  BLOCK: 'var(--crit)',
  THREAT: 'var(--warn)',
};

/** Value for a mode; undefined/null = sem dados (never 0). */
function valueFor(it: GeoItem, mode: Mode): Nullable<number> {
  switch (mode) {
    case 'TOTAL':
      return it.sessions;
    case 'ALLOW':
      return it.allow;
    case 'BLOCK':
      return it.block;
    case 'THREAT':
      return it.threat;
  }
}

function project(lat: number, lon: number): [number, number] {
  return [((lon + 180) / 360) * W, ((90 - lat) / 180) * H];
}

function GeoMap({ items, mode }: { items: GeoItem[]; mode: Mode }) {
  const placed = items
    .map((it) => ({ it, c: COUNTRY_CENTROIDS[it.country.toUpperCase()], v: valueFor(it, mode) }))
    .filter((x) => x.c && has(x.v)) as { it: GeoItem; c: { lat: number; lon: number; name: string }; v: number }[];
  const max = Math.max(1, ...placed.map((p) => p.v));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="geo-map" role="img" aria-label="Mapa equiretangular aproximado por país">
      <rect x={0} y={0} width={W} height={H} className="geo-bg" />
      {[-60, -30, 0, 30, 60].map((lat) => {
        const y = project(lat, 0)[1];
        return <line key={`lat${lat}`} x1={0} x2={W} y1={y} y2={y} className={lat === 0 ? 'geo-eq' : 'geo-grid'} />;
      })}
      {[-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150].map((lon) => {
        const x = project(0, lon)[0];
        return <line key={`lon${lon}`} x1={x} x2={x} y1={0} y2={H} className="geo-grid" />;
      })}
      {placed
        .sort((a, b) => b.v - a.v)
        .map(({ it, c, v }) => {
          const [x, y] = project(c.lat, c.lon);
          const r = 3 + Math.sqrt(v / max) * 22;
          return (
            <g key={it.country}>
              <circle cx={x} cy={y} r={r} fill={MODE_COLOR[mode]} fillOpacity={0.45} stroke={MODE_COLOR[mode]} strokeWidth={1.5}>
                <title>{`${c.name} (${it.country}): ${fmtNum(v)} sessões — posição aproximada`}</title>
              </circle>
              {r > 10 && (
                <text x={x} y={y + 4} textAnchor="middle" className="geo-label">
                  {it.country}
                </text>
              )}
            </g>
          );
        })}
    </svg>
  );
}

export function GeoPage() {
  const state = useApi<IntelGeo>('/intel/geo', 120_000);
  const [mode, setMode] = useState<Mode>('TOTAL');
  return (
    <div className="page">
      <PageHeader title="Geo" source="OBSERVED" />
      <Notice tone="warn">Geolocalização aproximada; não representa localização física exata.</Notice>
      <div className="segmented" role="radiogroup" aria-label="Modo">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            className={mode === m.id ? 'seg-active' : ''}
            onClick={() => setMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
      <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Sem dados de geolocalização.">
        {(d) => {
          const anyForMode = d.items.some((i) => has(valueFor(i, mode)));
          const unplaced = d.items.filter((i) => !COUNTRY_CENTROIDS[i.country.toUpperCase()]);
          const sorted = [...d.items].sort((a, b) => (valueFor(b, mode) ?? -1) - (valueFor(a, mode) ?? -1));
          return (
            <>
              <p className="muted small">Dataset: {d.dataset ?? 'não informado'}</p>
              {!anyForMode ? (
                <Notice tone="info">
                  Modo {mode}: <strong>sem dados</strong>. A API não fornece este recorte — exibido como ausência, não como
                  zero.
                </Notice>
              ) : (
                <div className="geo-wrap">
                  <GeoMap items={d.items} mode={mode} />
                  {unplaced.length > 0 && (
                    <p className="muted small">Sem centróide no mapa: {unplaced.map((u) => u.country).join(', ')} (listados na tabela).</p>
                  )}
                </div>
              )}
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">País</th>
                      <th scope="col">Sessões (total)</th>
                      <th scope="col">Volume</th>
                      <th scope="col">Permitido</th>
                      <th scope="col">Bloqueado</th>
                      <th scope="col">Ameaça</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.map((i) => (
                      <tr key={i.country}>
                        <td>
                          {COUNTRY_CENTROIDS[i.country.toUpperCase()]?.name ?? i.country} <span className="muted">({i.country})</span>
                        </td>
                        <td className="num"><Val text={fmtNum(i.sessions)} /></td>
                        <td className="num"><Val text={fmtBytes(i.bytes)} /></td>
                        <td className="num"><Val text={fmtNum(i.allow)} /></td>
                        <td className="num"><Val text={fmtNum(i.block)} /></td>
                        <td className="num"><Val text={fmtNum(i.threat)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          );
        }}
      </AsyncView>
    </div>
  );
}
