import type { ReactNode } from 'react';
import { SourceBadge } from '../design-system';
import { GateBadge } from './ObserveBanner';

/** Every operational page states whether it shows OBSERVED or CANDIDATE data and its module gate (§436, §475). */
export function PageHeader({ title, subtitle, source, gate, gateLabel, actions }: {
  title: string; subtitle?: ReactNode; source?: 'OBSERVED' | 'CANDIDATE' | 'BOTH'; gate?: string; gateLabel?: string; actions?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        <div className="row">
          <h1 style={{ margin: 0 }}>{title}</h1>
          {source === 'BOTH' ? (
            <>
              <SourceBadge source="OBSERVED" />
              <SourceBadge source="CANDIDATE" />
            </>
          ) : source ? (
            <SourceBadge source={source} />
          ) : null}
          {gate && <GateBadge gate={gate} label={gateLabel} />}
        </div>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}
