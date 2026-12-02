import { Suspense, useEffect, useMemo, useState } from 'react';
import { PendingChangeBar } from './PendingChangeBar';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { TipProvider } from '../ui/primitives';
import { useAuth } from '../auth/AuthContext';
import { ReauthDialog } from '../auth/ReauthDialog';
import { ConflictDialog } from '../candidate/ConflictDialog';
import { CommandPalette, Skeleton, type Command } from '../design-system';
import { isIp } from '../lib/net';
import { useReducedMotionPref } from '../lib/useReducedMotion';
import { NAV } from '../nav';
import { CandidateBar } from './CandidateBar';
import { LiveProvider } from './LiveContext';
import { ObserveBanner } from './ObserveBanner';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell() {
  const nav = useNavigate();
  const loc = useLocation();
  const { can } = useAuth();
  const reduced = useReducedMotionPref();
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.motion = reduced ? 'off' : 'on';
  }, [reduced]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const commands = useMemo<Command[]>(() => {
    const pages = NAV
      .filter((n) => can(n.perm))
      .map((n) => ({ id: `go:${n.path}:${n.label}`, label: `Ir para ${n.label}`, hint: n.path, keywords: n.keywords, run: () => nav(n.path) }));
    const actions: Command[] = [
      { id: 'a:link', label: 'Adicionar link de Internet', keywords: 'wan isp + link', run: () => nav('/rede/links?novo=1') },
      { id: 'a:vlan', label: 'Criar VLAN', keywords: '+ vlan', run: () => nav('/rede/vlans?novo=1') },
      { id: 'a:rule', label: 'Nova regra de firewall', keywords: '+ regra policy', run: () => nav('/firewall?novo=1') },
      { id: 'a:sim', label: 'Simular tráfego (candidato)', keywords: 'simulador', run: () => nav('/firewall?aba=simular') },
      { id: 'a:why', label: 'Diagnóstico: por que passou/bloqueou? (produção)', keywords: 'explicar packet path', run: () => nav('/firewall?aba=explicar') },
      { id: 'a:sess', label: 'Ver sessões', run: () => nav('/sessoes') },
      { id: 'a:steer', label: 'Por que usou este link?', keywords: 'sd-wan steering', run: () => nav('/sdwan?aba=explicar') },
    ];
    return [...actions, ...pages];
  }, [can, nav]);
  const dynamic = (q: string): Command[] => {
    const m = /^(?:buscar\s+ip\s+)?(.+)$/i.exec(q);
    const ip = m?.[1]?.trim() ?? '';
    const out: Command[] = [];
    if (isIp(ip)) out.push({ id: `ip:${ip}`, label: `Buscar ${ip} nas sessões`, run: () => nav(`/sessoes?q=${encodeURIComponent(ip)}`) });
    const rule = /^(?:mostrar\s+)?regra\s+(.+)$/i.exec(q);
    if (rule) out.push({ id: `rule:${rule[1]}`, label: `Mostrar regra “${rule[1]}”`, run: () => nav(`/firewall?q=${encodeURIComponent(rule[1])}`) });
    return out;
  };
  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'user'}>
      <TipProvider delayDuration={350}>
      <LiveProvider enabled>
        <a className="skip-link" href="#main">Pular para o conteúdo</a>
        <div className="flex min-h-screen bg-canvas">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar onPalette={() => setPalette(true)} onMenu={() => setMenu(true)} />
            <ObserveBanner />
            <PendingChangeBar />
            <main id="main" tabIndex={-1} className="min-w-0 flex-1 outline-none">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={loc.pathname.split('/')[1] ?? ''}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Suspense fallback={<div className="page"><Skeleton count={6} height={24} /></div>}>
                    <Outlet />
                  </Suspense>
                </motion.div>
              </AnimatePresence>
            </main>
          </div>
        </div>
        <Dialog.Root open={menu} onOpenChange={setMenu}>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-[70] bg-black/60 md:hidden" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-[71] outline-none md:hidden">
              <Dialog.Title className="sr-only">Menu</Dialog.Title>
              <Sidebar mobile onNavigate={() => setMenu(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <CandidateBar />
        <ConflictDialog />
        <ReauthDialog />
        <CommandPalette commands={commands} dynamic={dynamic} open={palette} onClose={() => setPalette(false)} />
      </LiveProvider>
      </TipProvider>
    </MotionConfig>
  );
}
