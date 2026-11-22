import { useMemo } from 'react';
import { useTimeline } from '../api/system';
import { useAuth } from '../auth/AuthContext';
import { Bell } from 'lucide-react';
import { Popover } from '../design-system';
import { ago } from '../lib/format';

const RELEVANT = /drift|error|gap|rollback|apply|denied|wan|down|conntrack|disk|certificate|threat/i;

/** Bell: recent operational events (drift, gaps, apply attempts, errors) from /forensics/timeline. */
export function NotificationCenter() {
  const { can } = useAuth();
  const tl = useTimeline(100, can('audit.read'));
  const items = useMemo(() => (tl.data?.items ?? []).filter((i) => RELEVANT.test(`${i.kind} ${i.summary}`)).slice(0, 20), [tl.data]);
  if (!can('audit.read')) return null;
  return (
    <Popover label="Notificações" trigger={
      <span className="relative inline-flex" aria-hidden>
        <Bell className="size-4" strokeWidth={1.75} />
        {items.length ? <span className="absolute -right-1.5 -top-1.5 min-w-[14px] rounded-full bg-alert px-0.5 text-center font-mono text-[9px] font-bold leading-[14px] text-[var(--fg-on-accent)]">{items.length > 9 ? '9+' : items.length}</span> : null}
      </span>
    }>
      <div className="col" style={{ width: 360, maxHeight: 420, overflow: 'auto' }}>
        {items.length === 0 && <span className="muted small">Sem alertas recentes.</span>}
        {items.map((i, idx) => (
          <div key={`${i.ts}-${idx}`} className="small">
            <strong>{i.kind}</strong> <span className="subtle">{ago(i.ts)}</span>
            <div className="muted">{i.summary}</div>
          </div>
        ))}
      </div>
    </Popover>
  );
}
