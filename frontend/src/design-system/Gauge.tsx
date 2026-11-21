import { motion } from 'motion/react';

const label = (v: number) => (v >= 90 ? 'EXCELENTE' : v >= 75 ? 'BOM' : v >= 50 ? 'REGULAR' : 'RUIM');

/** Quality gauge 0–100. `value === null` → explicit "SEM MEDIÇÃO" (never a fake 0, §421). */
export function Gauge({ value, size = 120, title }: { value: number | null; size?: number; title: string }) {
  const r = size / 2 - 10;
  const c = Math.PI * r;
  const v = value === null ? 0 : Math.max(0, Math.min(100, value));
  const tone = value === null ? 'var(--unknown)' : v >= 90 ? 'var(--ok)' : v >= 75 ? 'var(--chart-1)' : v >= 50 ? 'var(--warn)' : 'var(--crit)';
  return (
    <svg className="gauge" width={size} height={size / 2 + 26} role="img" aria-label={`${title}: ${value === null ? 'sem medição' : `${v} de 100`}`}>
      <path d={`M10 ${size / 2} A ${r} ${r} 0 0 1 ${size - 10} ${size / 2}`} stroke="var(--bg-sunken)" strokeWidth="10" fill="none" />
      {value !== null && (
        <motion.path
          d={`M10 ${size / 2} A ${r} ${r} 0 0 1 ${size - 10} ${size / 2}`}
          stroke={tone}
          strokeWidth="10"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v / 100) }}
          transition={{ duration: 0.6 }}
        />
      )}
      <text x="50%" y={size / 2 - 4} textAnchor="middle" fontSize="22" fontWeight="600">
        {value === null ? '—' : Math.round(v)}
      </text>
      <text x="50%" y={size / 2 + 16} textAnchor="middle" fontSize="10" fill="var(--fg-muted)">
        {value === null ? 'SEM MEDIÇÃO' : label(v)}
      </text>
    </svg>
  );
}
