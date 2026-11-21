import { useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { setNavigator } from './api/client';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { ReauthProvider } from './auth/Reauth';
import { CandidateProvider } from './candidate/CandidateContext';
import { Layout } from './components/Layout';
import { ErrorBox, Loading, Notice } from './components/ui';
import { NAV_ITEMS } from './nav';
import { LoginPage } from './pages/auth/LoginPage';
import { MfaEnrollPage } from './pages/auth/MfaEnrollPage';
import { PasswordChangePage } from './pages/auth/PasswordChangePage';
import { OverviewPage } from './pages/OverviewPage';
import { NetworkOverviewPage } from './pages/network/NetworkOverviewPage';
import { WanLinksPage } from './pages/network/WanLinksPage';
import { LanNetworksPage } from './pages/network/LanNetworksPage';
import { VlansPage } from './pages/network/VlansPage';
import { BondingPage } from './pages/network/BondingPage';
import { PolicyRoutingPage } from './pages/network/PolicyRoutingPage';
import { SdwanPage } from './pages/network/SdwanPage';
import { LinkQualityPage } from './pages/network/LinkQualityPage';
import { NetworkAdvancedPage } from './pages/network/NetworkAdvancedPage';
import { InterfacesPage } from './pages/InterfacesPage';
import { ZonesPage } from './pages/ZonesPage';
import { ObjectsPage } from './pages/ObjectsPage';
import { FirewallPage } from './pages/firewall/FirewallPage';
import { NatPage } from './pages/NatPage';
import { RoutingPage } from './pages/RoutingPage';
import { VpnPage } from './pages/VpnPage';
import { ProtectionPage } from './pages/ProtectionPage';
import { QosPage } from './pages/QosPage';
import { IntelPage } from './pages/IntelPage';
import { SessionsPage } from './pages/SessionsPage';
import { GeoPage } from './pages/GeoPage';
import { AsnPage } from './pages/AsnPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { LogsPage } from './pages/LogsPage';
import { ForensicsPage } from './pages/ForensicsPage';
import { CompliancePage } from './pages/CompliancePage';
import { UsersPage } from './pages/UsersPage';
import { AuditPage } from './pages/AuditPage';
import { SystemPage } from './pages/SystemPage';

/** Lets the non-React API client navigate (401 → login, 403 gates → auth screens). */
function NavigatorBridge() {
  const navigate = useNavigate();
  useEffect(() => {
    setNavigator((p) => navigate(p));
    return () => setNavigator(null);
  }, [navigate]);
  return null;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { me, probeError, refresh } = useAuth();
  const location = useLocation();
  if (me === undefined) return <Loading label="Verificando sessão…" />;
  if (me === null) {
    if (probeError) {
      return (
        <div className="auth-screen">
          <div className="auth-card">
            <ErrorBox error={probeError} onRetry={() => void refresh()} />
          </div>
        </div>
      );
    }
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (me.must_change_password) return <Navigate to="/auth/password" replace />;
  if (me.mfa_enroll_required) return <Navigate to="/auth/mfa" replace />;
  return <>{children}</>;
}

function RequirePerm({ perm, children }: { perm: string; children: ReactNode }) {
  const { can } = useAuth();
  if (!can(perm)) {
    return (
      <Notice tone="warn">
        Sem permissão para esta tela (requer <code>{perm}</code>).
      </Notice>
    );
  }
  return <>{children}</>;
}

/** "/" shows Visão Geral, or redirects to the first page the user may see. */
function Home() {
  const { can } = useAuth();
  if (can('dashboard.read')) return <OverviewPage />;
  const first = NAV_ITEMS.find((i) => can(i.perm));
  if (first && first.path !== '/') return <Navigate to={first.path} replace />;
  return <Notice tone="warn">Seu usuário não possui permissões de leitura. Contate um administrador.</Notice>;
}

function NotFound() {
  return <Notice tone="info">Página não encontrada.</Notice>;
}

const p = (perm: string, el: ReactNode) => <RequirePerm perm={perm}>{el}</RequirePerm>;

export function App() {
  return (
    <AuthProvider>
      <ReauthProvider>
        <CandidateProvider>
          <NavigatorBridge />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/auth/password" element={<PasswordChangePage />} />
            <Route path="/auth/mfa" element={<MfaEnrollPage />} />
            <Route
              element={
                <RequireAuth>
                  <Layout />
                </RequireAuth>
              }
            >
              <Route index element={<Home />} />
              <Route path="rede" element={p('network.read', <NetworkOverviewPage />)} />
              <Route path="rede/interfaces" element={p('network.read', <InterfacesPage />)} />
              <Route path="rede/links" element={p('network.read', <WanLinksPage />)} />
              <Route path="rede/redes-internas" element={p('network.read', <LanNetworksPage />)} />
              <Route path="rede/vlans" element={p('network.read', <VlansPage />)} />
              <Route path="rede/bonding" element={p('network.read', <BondingPage />)} />
              <Route path="rede/routing" element={p('routing.read', <RoutingPage />)} />
              <Route path="rede/policy-routing" element={p('routing.read', <PolicyRoutingPage />)} />
              <Route path="rede/sdwan" element={p('network.read', <SdwanPage />)} />
              <Route path="rede/qualidade" element={p('network.read', <LinkQualityPage />)} />
              <Route path="rede/avancado" element={p('network.read', <NetworkAdvancedPage />)} />
              <Route path="interfaces" element={p('network.read', <InterfacesPage />)} />
              <Route path="zonas" element={p('network.read', <ZonesPage />)} />
              <Route path="objetos" element={p('objects.read', <ObjectsPage />)} />
              <Route path="firewall" element={p('policy.read', <FirewallPage />)} />
              <Route path="nat" element={p('nat.read', <NatPage />)} />
              <Route path="roteamento" element={p('routing.read', <RoutingPage />)} />
              <Route path="vpn" element={p('vpn.read', <VpnPage />)} />
              <Route path="protecao" element={p('security.read', <ProtectionPage />)} />
              <Route path="qos" element={p('network.read', <QosPage />)} />
              <Route path="inteligencia" element={p('intel.read', <IntelPage />)} />
              <Route path="sessoes" element={p('sessions.read', <SessionsPage />)} />
              <Route path="geo" element={p('intel.read', <GeoPage />)} />
              <Route path="asn" element={p('intel.read', <AsnPage />)} />
              <Route path="incidentes" element={p('security.read', <IncidentsPage />)} />
              <Route path="logs" element={p('system.read', <LogsPage />)} />
              <Route path="forense" element={p('security.read', <ForensicsPage />)} />
              <Route path="conformidade" element={p('compliance.read', <CompliancePage />)} />
              <Route path="usuarios" element={p('users.read', <UsersPage />)} />
              <Route path="auditoria" element={p('audit.read', <AuditPage />)} />
              <Route path="sistema" element={p('system.read', <SystemPage />)} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </CandidateProvider>
      </ReauthProvider>
    </AuthProvider>
  );
}
