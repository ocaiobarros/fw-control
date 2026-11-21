import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../auth/AuthContext';
import { NAV, type NavItem } from '../nav';
import { load, save } from '../lib/storage';

export function Sidebar() {
  const { can } = useAuth();
  const loc = useLocation();
  const [collapsed, setCollapsed] = useState<boolean>(() => load('sidebar.collapsed', false));
  const items = NAV.filter((n) => can(n.perm));
  return (
    <nav
      aria-label="Navegação principal"
      className="no-print"
      style={{
        width: collapsed ? 'var(--sidebar-w-collapsed)' : 'var(--sidebar-w)', transition: 'width var(--dur-base) var(--ease)', flexShrink: 0,
        borderRight: '1px solid var(--border)', background: 'var(--bg-elev)', overflowY: 'auto', overflowX: 'hidden',
        position: 'sticky', top: 0, height: '100vh', zIndex: 20,
      }}
    >
      <div className="row between" style={{ padding: '14px 12px' }}>
        {!collapsed && <strong>FIREWALL CONTROL</strong>}
        <button type="button" className="btn ghost icon" aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'} onClick={() => { setCollapsed(!collapsed); save('sidebar.collapsed', !collapsed); }}>
          {collapsed ? '»' : '«'}
        </button>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: '0 8px 16px' }}>
        {items.map((n) => (
          <Entry key={n.path} item={n} collapsed={collapsed} open={!!n.children && loc.pathname.startsWith(n.path)} can={can} />
        ))}
      </ul>
    </nav>
  );
}

function Entry({ item, collapsed, open, can }: { item: NavItem; collapsed: boolean; open: boolean; can: (p: string) => boolean }) {
  const linkStyle = ({ isActive }: { isActive: boolean }) => ({
    display: 'flex', gap: 10, alignItems: 'center', padding: '8px 10px', borderRadius: 'var(--radius-md)', textDecoration: 'none',
    color: isActive ? 'var(--fg)' : 'var(--fg-muted)', background: isActive ? 'var(--bg-active)' : 'transparent', fontWeight: isActive ? 600 : 400,
  });
  return (
    <li>
      <NavLink to={item.path} end={item.path === '/' || !!item.children} style={linkStyle} title={collapsed ? item.label : undefined}>
        <span aria-hidden style={{ width: 18, textAlign: 'center' }}>{item.icon}</span>
        {!collapsed && <span>{item.label}</span>}
      </NavLink>
      <AnimatePresence initial={false}>
        {item.children && open && !collapsed && (
          <motion.ul
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            style={{ listStyle: 'none', margin: 0, padding: '0 0 4px 26px', overflow: 'hidden' }}
          >
            {item.children.filter((c) => can(c.perm) && c.path !== item.path).map((c) => (
              <li key={c.path}>
                <NavLink to={c.path} style={linkStyle} end>
                  <span className="small">{c.label}</span>
                </NavLink>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </li>
  );
}
