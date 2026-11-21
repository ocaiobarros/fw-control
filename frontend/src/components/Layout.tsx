import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { NAV_ITEMS } from '../nav';
import { Banner } from './Banner';

export function Layout() {
  const { me, can, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const inNetwork = location.pathname === '/rede' || location.pathname.startsWith('/rede/');
  const items = NAV_ITEMS.filter((i) => can(i.perm));

  const onLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Ir para o conteúdo
      </a>
      <Banner />
      <div className="app-body">
        <nav className="sidenav" aria-label="Menu principal">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">◆</span>
            <span>FIREWALL CONTROL</span>
          </div>
          <ul>
            {items.map((i) => (
              <li key={i.path}>
                <NavLink
                  to={i.path}
                  end={i.path === '/'}
                  className={({ isActive }) => (isActive ? 'active' : '')}
                  aria-expanded={i.children ? inNetwork : undefined}
                >
                  {i.label}
                  {i.children ? <span className="nav-caret" aria-hidden="true">{inNetwork ? '▾' : '▸'}</span> : null}
                </NavLink>
                {i.children && inNetwork && (
                  <ul className="subnav" aria-label={`Submenu ${i.label}`}>
                    {i.children
                      .filter((c) => can(c.perm))
                      .map((c) => (
                        <li key={c.path}>
                          <NavLink to={c.path} end className={({ isActive }) => (isActive ? 'active' : '')}>
                            {c.label}
                          </NavLink>
                        </li>
                      ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          <div className="sidenav-foot">
            <div className="who" title={me?.roles.join(', ')}>
              <strong>{me?.display_name || me?.username}</strong>
              <small>{me?.roles.join(', ')}</small>
            </div>
            <button type="button" className="btn btn-small" onClick={onLogout}>
              Sair
            </button>
          </div>
        </nav>
        <main id="main" className="main" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
