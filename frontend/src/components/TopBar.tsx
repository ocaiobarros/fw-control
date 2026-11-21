import { useSystemInfo } from '../api/system';
import { useAuth } from '../auth/AuthContext';
import { Button, Popover } from '../design-system';
import { useTheme, type ThemeMode } from '../lib/theme';
import { ConnectionStatus } from './ConnectionStatus';
import { HealthPanel } from './HealthPanel';
import { NotificationCenter } from './NotificationCenter';

export function TopBar({ onPalette }: { onPalette: () => void }) {
  const info = useSystemInfo();
  const { user, logout } = useAuth();
  const { mode, setMode } = useTheme();
  return (
    <header
      className="no-print"
      style={{
        height: 'var(--topbar-h)', display: 'flex', alignItems: 'center', gap: 12, padding: '0 16px', borderBottom: '1px solid var(--border)',
        background: 'var(--bg-elev)', position: 'sticky', top: 0, zIndex: 30,
      }}
    >
      <span className="mono small" title="Nó gerenciado">{info.data?.node_id ?? info.data?.hostname ?? '…'}</span>
      <HealthPanel />
      <ConnectionStatus />
      <span className="spacer" />
      <Button size="sm" onClick={onPalette} aria-keyshortcuts="Control+K">⌕ Buscar  <kbd className="small subtle">Ctrl K</kbd></Button>
      <NotificationCenter />
      <Popover label="Usuário" trigger={<span>{user?.display_name || user?.username} ▾</span>}>
        <div className="col" style={{ minWidth: 220 }}>
          <div className="small muted">{user?.roles.join(', ')}</div>
          <label className="small muted" htmlFor="theme-sel">Tema</label>
          <select id="theme-sel" className="select" value={mode} onChange={(e) => setMode(e.target.value as ThemeMode)}>
            <option value="SYSTEM">Sistema</option>
            <option value="LIGHT">Claro</option>
            <option value="DARK">Escuro</option>
          </select>
          <Button onClick={() => void logout()}>Sair</Button>
        </div>
      </Popover>
    </header>
  );
}
