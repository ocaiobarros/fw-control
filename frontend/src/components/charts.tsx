// Tiny inline-SVG charts (no chart library). Missing samples are drawn as gaps, never as zero.
import type { Nullable } from '../api/types';
import { has } from '../format';

export const SERIES_COLORS = { rx: 'var(--series-1)', tx: 'var(--series-2)' } as const;

/** Line sparkline; null samples break the line (gap). */
export function Sparkline({
  values,
  width = 140,
  height = 32,
  color = 'var(--series-1)',
  label,
  format,
}: {
  values: Nullable<number>[];
  width?: number;
  height?: number;
  color?: string;
  label: string;
  format?: (v: number) => string;
}) {
  const known = values.filter(has) as number[];
  if (known.length === 0) {
    return (
      <svg width={width} height={height} role="img" aria-label={`${label}: sem dados`} className="spark">
        <line x1={0} y1={height - 1} x2={width} y2={height - 1} className="spark-gap" />
        <text x={4} y={height / 2 + 4} className="spark-text">
          sem dados
        </text>
      </svg>
    );
  }
  const max = Math.max(...known, 1);
  const n = Math.max(values.length - 1, 1);
  const pad = 2;
  const x = (i: number) => (i / n) * (width - pad * 2) + pad;
  const y = (v: number) => height - pad - (v / max) * (height - pad * 2);
  const segments: string[] = [];
  let current = '';
  values.forEach((v, i) => {
    if (!has(v)) {
      if (current) segments.push(current);
      current = '';
      return;
    }
    current += `${current ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
  });
  if (current) segments.push(current);
  const lastIdx = values.length - 1;
  const last = values[lastIdx];
  const fmt = format ?? ((v: number) => String(v));
  return (
    <svg width={width} height={height} role="img" aria-label={label} className="spark">
      <title>{`${label} — último: ${has(last) ? fmt(last) : 'sem dados'}; máx.: ${fmt(max)}`}</title>
      {segments.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {has(last) && <circle cx={x(lastIdx)} cy={y(last)} r={3} fill={color} stroke="var(--surface)" strokeWidth={2} />}
    </svg>
  );
}

/** Horizontal bar relative to `max`. Absent value renders a hatched "sem dados" track. */
export function HBar({
  value,
  max,
  color = 'var(--series-1)',
  label,
  text,
}: {
  value: Nullable<number>;
  max: number;
  color?: string;
  label: string;
  text: string;
}) {
  const w = 120;
  const h = 10;
  if (!has(value)) {
    return (
      <span className="hbar">
        <svg width={w} height={h} role="img" aria-label={`${label}: sem dados`}>
          <rect x={0} y={0} width={w} height={h} rx={4} className="hbar-nodata" />
        </svg>
        <span className="nodata">sem dados</span>
      </span>
    );
  }
  const frac = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <span className="hbar">
      <svg width={w} height={h} role="img" aria-label={`${label}: ${text}`}>
        <title>{`${label}: ${text}`}</title>
        <rect x={0} y={0} width={w} height={h} rx={4} className="hbar-track" />
        {frac > 0 && <rect x={0} y={0} width={Math.max(4, frac * w)} height={h} rx={4} fill={color} />}
      </svg>
      <span className="hbar-text">{text}</span>
    </span>
  );
}

/** Usage meter (0..1) with threshold coloring. */
export function Meter({ ratio, label, text }: { ratio: Nullable<number>; label: string; text: string }) {
  const w = 220;
  const h = 14;
  if (!has(ratio)) {
    return (
      <div className="meter">
        <svg width={w} height={h} role="img" aria-label={`${label}: sem dados`}>
          <rect x={0} y={0} width={w} height={h} rx={4} className="hbar-nodata" />
        </svg>
        <span className="nodata">sem dados</span>
      </div>
    );
  }
  const r = Math.max(0, Math.min(1, ratio));
  const tone = r >= 0.9 ? 'var(--crit)' : r >= 0.7 ? 'var(--warn)' : 'var(--ok)';
  return (
    <div className="meter">
      <svg width={w} height={h} role="img" aria-label={`${label}: ${text}`}>
        <title>{`${label}: ${text}`}</title>
        <rect x={0} y={0} width={w} height={h} rx={4} className="hbar-track" />
        {r > 0 && <rect x={0} y={0} width={Math.max(4, r * w)} height={h} rx={4} fill={tone} />}
      </svg>
      <span>{text}</span>
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <ul className="legend" aria-label="Legenda">
      {items.map((it) => (
        <li key={it.label}>
          <span className="legend-swatch" style={{ background: it.color }} aria-hidden="true" />
          {it.label}
        </li>
      ))}
    </ul>
  );
}
