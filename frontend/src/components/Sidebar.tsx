import { motion } from 'motion/react';
import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen, ShieldHalf } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { load, save } from '../lib/storage';
import { NAV_GROUPS, type NavItem } from '../nav';
import { cn, Tip } from '../ui/primitives';

export function Sidebar({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void } = {}) {
  const { can } = useAuth();
  const [stored, setCollapsed] = useState<boolean>(() => load('sidebar.collapsed', false));
  const collapsed = mobile ? false : stored;
  const toggle = () => {
    setCollapsed(!stored);
    save('sidebar.collapsed', !stored);
  };
  return (
    <motion.nav
      aria-label="Navegação principal"
      className={cn('no-print z-20 h-screen shrink-0 flex-col border-r border-subtle bg-surface-1', mobile ? 'flex' : 'sticky top-0 hidden md:flex')}
      animate={{ width: collapsed ? 56 : mobile ? 264 : 232 }}
      initial={false}
      transition={{ type: 'spring', stiffness: 420, damping: 40 }}
    >
      <div className="flex h-[var(--topbar-h)] items-center gap-2 border-b border-subtle px-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-accent text-[var(--fg-on-accent)]">
          <ShieldHalf className="size-4" strokeWidth={2.2} />
        </span>
        {!collapsed && (
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[13px] font-semibold tracking-tight text-fg-strong">Firewall Control</span>
            <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-fg-tertiary">regras do painel ativas</span>
          </span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-2 [scrollbar-width:thin]">
        {NAV_GROUPS.map((g) => {
          const items = g.items.filter((i) => can(i.perm));
          if (!items.length) return null;
          return (
            <div key={g.id} className="mb-3">
              {!collapsed ? (
                <div className="px-2 pb-1 pt-1 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-fg-tertiary">{g.label}</div>
              ) : (
                <div className="mx-2 my-2 h-px bg-[var(--border-subtle)]" />
              )}
              <ul className="space-y-px">
                {items.map((i) => (
                  <Entry key={i.path} item={i} collapsed={collapsed} onNavigate={onNavigate} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {!mobile && <button
        type="button"
        onClick={toggle}
        className="flex h-10 items-center gap-2 border-t border-subtle px-4 text-[12px] text-fg-tertiary transition-colors hover:text-fg"
        aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
      >
        {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        {!collapsed && 'Recolher'}
      </button>}
    </motion.nav>
  );
}

function Entry({ item, collapsed, onNavigate }: { item: NavItem; collapsed: boolean; onNavigate?: () => void }) {
  const Icon = item.icon;
  if (item.future) {
    return (
      <li>
        <Tip content={`${item.label}: feature congelada nesta fase (sem página até nova autorização).`} side="right">
          <span aria-disabled="true" tabIndex={0} className="flex h-7 cursor-not-allowed items-center gap-2.5 rounded-md px-2 text-[12.5px] text-fg-tertiary">
            <Icon className="size-[15px] shrink-0 opacity-60" strokeWidth={1.75} />
            {!collapsed && (
              <>
                <span className="truncate opacity-80">{item.label}</span>
                <span className="ml-auto rounded px-1 font-mono text-[9.5px] tracking-wider ring-1 ring-[var(--border-strong)]">FUTURE</span>
              </>
            )}
          </span>
        </Tip>
      </li>
    );
  }
  const link = (
    <NavLink
      to={item.path}
      onClick={onNavigate}
      end={item.path === '/' || item.path === '/rede'}
      className={({ isActive }) =>
        cn(
          'relative flex h-7 items-center gap-2.5 rounded-md px-2 text-[12.5px] transition-colors duration-[var(--dur-micro)]',
          isActive ? 'text-fg-strong' : 'text-fg-secondary hover:bg-[var(--hover)] hover:text-fg',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="nav-active"
              className="absolute inset-0 rounded-md bg-[var(--active)] shadow-[inset_0_0_0_1px_var(--border-strong)]"
              transition={{ type: 'spring', stiffness: 520, damping: 38 }}
            />
          )}
          <Icon className="relative size-[15px] shrink-0" strokeWidth={1.75} />
          {!collapsed && <span className="relative truncate">{item.label}</span>}
        </>
      )}
    </NavLink>
  );
  return <li>{collapsed ? <Tip content={item.label} side="right">{link}</Tip> : link}</li>;
}
