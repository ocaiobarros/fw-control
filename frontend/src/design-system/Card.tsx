import type { HTMLAttributes, ReactNode } from 'react';
import { Tooltip } from './Tooltip';

export function Card({ title, actions, children, className = '', interactive = false, ...rest }: Omit<HTMLAttributes<HTMLDivElement>, 'title'> & { title?: ReactNode; actions?: ReactNode; interactive?: boolean }) {
  return (
    <section className={`card ${interactive ? 'interactive' : ''} ${className}`} {...rest}>
      {(title || actions) && (
        <div className="card-head">
          {typeof title === 'string' ? <h3>{title}</h3> : title}
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function MetricCard({ label, value, sub, rawValue, badge }: { label: string; value: ReactNode; sub?: ReactNode; rawValue?: string; badge?: ReactNode }) {
  const v = <div className="value">{value}</div>;
  return (
    <section className="card metric" aria-label={label}>
      <div className="row between">
        <span className="label">{label}</span>
        {badge}
      </div>
      {rawValue ? <Tooltip text={rawValue}>{v}</Tooltip> : v}
      {sub && <div className="sub">{sub}</div>}
    </section>
  );
}
