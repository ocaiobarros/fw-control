import * as RDropdown from '@radix-ui/react-dropdown-menu';
import { ChevronDown, Command as CommandIcon, Eye, LogOut, Menu, Rows3, Rows4, Search } from 'lucide-react';
import { useState } from 'react';
import { useSystemInfo } from '../api/system';
import { useAuth } from '../auth/AuthContext';
import { applyDensity, getDensity, useTheme, type Density, type ThemeMode } from '../lib/theme';
import { SemBadge, Tip } from '../ui/primitives';
import { ConnectionStatus } from './ConnectionStatus';
import { NotificationCenter } from './NotificationCenter';
import { HealthStrip } from './shell/HealthStrip';

export function TopBar({ onPalette, onMenu }: { onPalette: () => void; onMenu?: () => void }) {
  const info = useSystemInfo();
  const { user, logout } = useAuth();
  const { mode, setMode } = useTheme();
  const [density, setDensity] = useState<Density>(getDensity);
  const host = info.data?.hostname ?? null;
  const name = user?.display_name || user?.username || '';
  return (
    <header className="no-print sticky top-0 z-30 flex h-[var(--topbar-h)] items-center gap-3 border-b border-subtle bg-[color-mix(in_oklab,var(--canvas)_88%,transparent)] px-3 backdrop-blur-md">
      <button type="button" onClick={onMenu} className="grid size-8 place-items-center rounded-md text-fg-secondary hover:bg-[var(--hover)] md:hidden" aria-label="Abrir menu"><Menu className="size-4" /></button>
      {/* hostname: nunca desaparece; truncado visualmente com o nome completo no tooltip */}
      <Tip content={host ? `Host gerenciado: ${host}${info.data?.node_id && info.data.node_id !== host ? ` (nó ${info.data.node_id})` : ''}` : 'Hostname ainda não carregado'}>
        <span className="flex min-w-0 max-w-[240px] shrink-0 items-center gap-2 rounded-md px-1.5 py-1">
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.12em] text-fg-tertiary 2xl:inline">host</span>
          <span className="truncate font-mono text-[12.5px] font-medium text-fg-strong">{host ?? 'UNKNOWN'}</span>
        </span>
      </Tip>
      <span className="hidden h-5 w-px bg-[var(--border-subtle)] 2xl:block" />
      <span className="hidden min-w-0 md:flex"><HealthStrip /></span>
      <span className="min-w-2 flex-1" />
      <Tip content="ADOPTION_NOT_AUTHORIZED: o produto apenas observa. Nenhuma alteração é aplicada ao firewall.">
        <span className="shrink-0"><Tip content="Escrita no firewall ligada só para as Regras do painel (chains próprias, desfazer automático). Rotas, interfaces e regras dos scripts: somente leitura."><span><SemBadge sem="allow" className="whitespace-nowrap"><Eye className="size-3" /><span className="hidden sm:inline"> escrita: regras do painel</span></SemBadge></span></Tip></span>
      </Tip>
      <ConnectionStatus />
      <button
        type="button"
        onClick={onPalette}
        aria-keyshortcuts="Control+K"
        aria-label="Buscar (Ctrl+K)"
        className="group flex h-7 w-8 shrink-0 items-center justify-center gap-2 md:w-[180px] md:justify-start 2xl:w-[260px] rounded-md bg-surface-2 px-2 text-[12px] text-fg-tertiary shadow-[inset_0_0_0_1px_var(--border-subtle)] transition-colors hover:text-fg-secondary hover:shadow-[inset_0_0_0_1px_var(--border-strong)]"
      >
        <Search className="size-3.5" />
        <span className="hidden truncate md:inline">IP, CIDR, regra, interface…</span>
        <kbd className="ml-auto hidden md:flex items-center gap-0.5 rounded bg-surface-3 px-1 font-mono text-[10px] text-fg-secondary">
          <CommandIcon className="size-2.5" />K
        </kbd>
      </button>
      <NotificationCenter />
      <RDropdown.Root>
        <RDropdown.Trigger className="flex h-7 max-w-[150px] shrink-0 items-center gap-2 rounded-md px-1.5 text-[12.5px] text-fg hover:bg-[var(--hover)]">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface-3 font-mono text-[10px] font-semibold uppercase text-fg-strong">{name.slice(0, 1) || '?'}</span>
          <span className="hidden truncate md:inline" title={name}>{name}</span>
          <ChevronDown className="size-3 shrink-0 text-fg-tertiary" />
        </RDropdown.Trigger>
        <RDropdown.Portal>
          <RDropdown.Content align="end" sideOffset={6} className="z-[80] w-60 rounded-lg border border-strong bg-surface-2 p-1 text-[12.5px] shadow-[var(--shadow-float)]">
            <div className="px-2 py-1.5">
              <div className="truncate font-medium text-fg-strong" title={name}>{name}</div>
              <div className="truncate font-mono text-[11px] text-fg-tertiary">{user?.roles.join(', ')}</div>
            </div>
            <RDropdown.Separator className="my-1 h-px bg-[var(--border-subtle)]" />
            <RDropdown.Label className="px-2 pt-1 font-mono text-[10px] uppercase tracking-wider text-fg-tertiary">Tema</RDropdown.Label>
            <RDropdown.RadioGroup value={mode} onValueChange={(v) => setMode(v as ThemeMode)}>
              {(['DARK', 'LIGHT', 'SYSTEM'] as ThemeMode[]).map((m) => (
                <RDropdown.RadioItem key={m} value={m} className="flex cursor-pointer items-center rounded px-2 py-1 outline-none data-[highlighted]:bg-[var(--hover)] data-[state=checked]:text-fg-strong">
                  {m === 'DARK' ? 'Escuro' : m === 'LIGHT' ? 'Claro' : 'Sistema'}
                  <RDropdown.ItemIndicator className="ml-auto size-1.5 rounded-full bg-accent" />
                </RDropdown.RadioItem>
              ))}
            </RDropdown.RadioGroup>
            <RDropdown.Label className="px-2 pt-2 font-mono text-[10px] uppercase tracking-wider text-fg-tertiary">Densidade</RDropdown.Label>
            <RDropdown.RadioGroup value={density} onValueChange={(v) => { setDensity(v as Density); applyDensity(v as Density); }}>
              <RDropdown.RadioItem value="compact" className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 outline-none data-[highlighted]:bg-[var(--hover)]">
                <Rows4 className="size-3.5" /> Compact
                <RDropdown.ItemIndicator className="ml-auto size-1.5 rounded-full bg-accent" />
              </RDropdown.RadioItem>
              <RDropdown.RadioItem value="comfortable" className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 outline-none data-[highlighted]:bg-[var(--hover)]">
                <Rows3 className="size-3.5" /> Comfortable
                <RDropdown.ItemIndicator className="ml-auto size-1.5 rounded-full bg-accent" />
              </RDropdown.RadioItem>
            </RDropdown.RadioGroup>
            <RDropdown.Separator className="my-1 h-px bg-[var(--border-subtle)]" />
            <RDropdown.Item onSelect={() => void logout()} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-drop outline-none data-[highlighted]:bg-[var(--drop-bg)]">
              <LogOut className="size-3.5" /> Sair
            </RDropdown.Item>
          </RDropdown.Content>
        </RDropdown.Portal>
      </RDropdown.Root>
    </header>
  );
}
