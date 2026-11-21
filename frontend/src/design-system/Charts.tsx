import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';

export interface SeriesDef {
  key: string;
  label: string;
  color?: string;
}

/** Time-series area chart (bounded points). Points with null are gaps, not zeros. */
export function SeriesChart<T extends Record<string, unknown>>({ data, series, height = 180, format, xKey = 'ts' }: {
  data: T[]; series: SeriesDef[]; height?: number; format?: (v: number) => string; xKey?: string;
}) {
  const colors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)'];
  return (
    <div style={{ width: '100%', height }} role="img" aria-label={`Gráfico: ${series.map((s) => s.label).join(', ')}`}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey={xKey} hide />
          <YAxis width={64} tickFormatter={(v: number) => (format ? format(v) : String(v))} tick={{ fill: 'var(--fg-muted)', fontSize: 11 }} />
          <RTooltip formatter={(v: unknown) => (typeof v === 'number' && format ? format(v) : String(v))} contentStyle={{ background: 'var(--bg-elev)', border: '1px solid var(--border)' }} />
          {series.map((s, i) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color ?? colors[i % 4]} fill={s.color ?? colors[i % 4]} fillOpacity={0.15} connectNulls={false} isAnimationActive={false} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Sparkline({ values, height = 32, color = 'var(--chart-1)' }: { values: (number | null)[]; height?: number; color?: string }) {
  const data = values.map((v, i) => ({ i, v }));
  return (
    <div style={{ width: '100%', height }} aria-hidden>
      <ResponsiveContainer>
        <LineChart data={data}>
          <Line type="monotone" dataKey="v" stroke={color} dot={false} strokeWidth={1.5} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal bar list (top-N) as plain HTML: lightweight and accessible. */
export function BarList({ items, format }: { items: { key: string; value: number; label?: string }[]; format: (v: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="col">
      {items.map((it) => (
        <li key={it.key}>
          <div className="row between small">
            <span className="mono">{it.label ?? it.key}</span>
            <span>{format(it.value)}</span>
          </div>
          <div style={{ height: 6, background: 'var(--bg-sunken)', borderRadius: 4 }}>
            <div style={{ height: 6, width: `${(100 * it.value) / max}%`, background: 'var(--chart-1)', borderRadius: 4, transition: 'width var(--dur-slow) var(--ease)' }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
