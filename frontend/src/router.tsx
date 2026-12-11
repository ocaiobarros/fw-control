import { lazy, type ReactNode } from 'react';
import { Navigate, createBrowserRouter, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { RequirePerm } from './components/RequirePerm';
import { useAuth } from './auth/AuthContext';
import LoginPage from './auth/LoginPage';
import PasswordChangePage from './auth/PasswordChangePage';
import MfaEnrollPage from './auth/MfaEnrollPage';
import { Skeleton } from './design-system';

// Route-level code splitting (§472).
const L = {
  Overview: lazy(() => import('./features/overview/OverviewPage')),
  NetOverview: lazy(() => import('./features/network/NetworkOverviewPage')),
  Interfaces: lazy(() => import('./features/network/InterfacesPage')),
  Zones: lazy(() => import('./features/network/NetworkObserved').then((m) => ({ default: m.ZonesObservedPage }))),
  Links: lazy(() => import('./features/network/NetworkObserved').then((m) => ({ default: m.LinksObservedPage }))),
  Lan: lazy(() => import('./features/network/NetworkObserved').then((m) => ({ default: m.InternalObservedPage }))),
  Vlans: lazy(() => import('./features/network/VlansPage')),
  Bonding: lazy(() => import('./features/network/BondingPage')),
  Routing: lazy(() => import('./features/network/RoutingPage')),
  PolicyRouting: lazy(() => import('./features/network/PolicyRoutingPage')),
  Quality: lazy(() => import('./features/sdwan/LinkQualityPage')),
  NetAdvanced: lazy(() => import('./features/network/NetworkAdvancedPage')),
  Objects: lazy(() => import('./features/system/AdminObserved').then((m) => ({ default: m.ObjectsObservedPage }))),
  Firewall: lazy(() => import('./features/firewall/FirewallPage')),
  Nat: lazy(() => import('./features/nat/NatPage')),
  DnsExc: lazy(() => import('./features/security/DnsExceptionsPage')),
  Sdwan: lazy(() => import('./features/sdwan/SdwanPage')),
  Vpn: lazy(() => import('./features/vpn/VpnPage')),
  Protection: lazy(() => import('./features/security/ObservedSecurity').then((m) => ({ default: m.ProtectionObservedPage }))),
  Qos: lazy(() => import('./features/security/ObservedSecurity').then((m) => ({ default: m.QosObservedPage }))),
  Intel: lazy(() => import('./features/intel/IntelPage')),
  Sessions: lazy(() => import('./features/sessions/SessionsPage')),
  Geo: lazy(() => import('./features/intel/GeoPage')),
  Asn: lazy(() => import('./features/intel/AsnPage')),
  Incidents: lazy(() => import('./features/security/IncidentsPage')),
  Logs: lazy(() => import('./features/audit/LogsPage')),
  Forensics: lazy(() => import('./features/audit/ForensicsPage')),
  Compliance: lazy(() => import('./features/system/AdminObserved').then((m) => ({ default: m.ComplianceObservedPage }))),
  Approvals: lazy(() => import('./features/approvals/ApprovalsPage')),
  History: lazy(() => import('./features/config-history/ObservedHistoryPage')),
  Users: lazy(() => import('./features/users/UsersPage')),
  Audit: lazy(() => import('./features/audit/AuditPage')),
  System: lazy(() => import('./features/system/AdminObserved').then((m) => ({ default: m.SystemObservedPage }))),
};

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="page"><Skeleton count={4} height={24} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (user.must_change_password) return <Navigate to="/auth/password" replace />;
  if (user.mfa_enroll_required) return <Navigate to="/auth/mfa" replace />;
  return <>{children}</>;
}

const P = (perm: string, el: ReactNode) => <RequirePerm perm={perm}>{el}</RequirePerm>;

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/auth/password', element: <PasswordChangePage /> },
  { path: '/auth/mfa', element: <MfaEnrollPage /> },
  {
    path: '/',
    element: (
      <Protected>
        <AppShell />
      </Protected>
    ),
    children: [
      { index: true, element: P('dashboard.read', <L.Overview />) },
      { path: 'rede', element: P('network.read', <L.NetOverview />) },
      { path: 'rede/interfaces', element: P('network.read', <L.Interfaces />) },
      { path: 'rede/zonas', element: P('network.read', <L.Zones />) },
      { path: 'rede/links', element: P('network.read', <L.Links />) },
      { path: 'rede/internas', element: P('network.read', <L.Lan />) },
      { path: 'rede/vlans', element: P('network.read', <L.Vlans />) },
      { path: 'rede/bonding', element: P('network.read', <L.Bonding />) },
      { path: 'rede/routing', element: P('routing.read', <L.Routing />) },
      { path: 'rede/policy-routing', element: P('routing.read', <L.PolicyRouting />) },
      { path: 'rede/qualidade', element: P('network.read', <L.Quality />) },
      { path: 'rede/avancado', element: P('network.read', <L.NetAdvanced />) },
      { path: 'objetos', element: P('objects.read', <L.Objects />) },
      { path: 'firewall', element: P('policy.read', <L.Firewall />) },
      { path: 'firewall/:tab', element: P('policy.read', <L.Firewall />) },
      { path: 'nat', element: P('nat.read', <L.Nat />) },
      { path: 'dns/excecoes', element: P('policy.read', <L.DnsExc />) },
      { path: 'sdwan', element: P('network.read', <L.Sdwan />) },
      { path: 'vpn', element: P('vpn.read', <L.Vpn />) },
      { path: 'vpn/:tab', element: P('vpn.read', <L.Vpn />) },
      { path: 'protecao', element: P('security.read', <L.Protection />) },
      { path: 'qos', element: P('network.read', <L.Qos />) },
      { path: 'inteligencia', element: P('intel.read', <L.Intel />) },
      { path: 'sessoes', element: P('sessions.read', <L.Sessions />) },
      { path: 'geo', element: P('intel.read', <L.Geo />) },
      { path: 'asn', element: P('intel.read', <L.Asn />) },
      { path: 'incidentes', element: P('audit.read', <L.Incidents />) },
      { path: 'logs', element: P('system.read', <L.Logs />) },
      { path: 'forense', element: P('audit.read', <L.Forensics />) },
      { path: 'conformidade', element: P('compliance.read', <L.Compliance />) },
      { path: 'aprovacoes', element: P('policy.read', <L.Approvals />) },
      { path: 'historico', element: P('policy.read', <L.History />) },
      { path: 'usuarios', element: P('users.read', <L.Users />) },
      { path: 'auditoria', element: P('audit.read', <L.Audit />) },
      { path: 'sistema', element: P('system.read', <L.System />) },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
