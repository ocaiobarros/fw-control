import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManagedRule, ManagedStatus } from '../../../../api/types';
import { TipProvider } from '../../../../ui/primitives';

const R = (id: string, extra: Partial<ManagedRule> = {}): ManagedRule => ({ id, kind: 'ALLOW_IN', enabled: true, proto: 'udp', iif: 'enp3s0', oif: null, src: [], dst: [],
  dport: ['1196'], to_addr: null, to_port: null, description: 'VPN nova', ...extra });
let STATUS: ManagedStatus;
const confirm = vi.fn();
const rollback = vi.fn();
vi.mock('../../../../api/observed', () => ({
  useManaged: () => ({ data: STATUS, isLoading: false, error: null, refetch: () => {} }),
  useManagedHistory: () => ({ data: { events: [{ ts: 1, op: 'rollback', by: 'watchdog', result: 'RESTORED', tx: 'abcdef012345' }] } }),
  useManagedPlan: () => ({ mutate: vi.fn(), data: undefined, error: null, isPending: false }),
  useManagedApply: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useManagedConfirm: () => ({ mutate: confirm, isPending: false, error: null }),
  useManagedRollback: () => ({ mutate: rollback, isPending: false, error: null }),
  useInterfaces: () => ({ data: { items: [{ name: 'enp3s0' }, { name: 'enp4s0' }] } }),
}));
import { describe as describeRule, ManagedRules } from '../ManagedRules';
import { mmss, PendingChangeBar } from '../../../../components/PendingChangeBar';

const ui = (n: React.ReactNode) => render(<TipProvider><MemoryRouter>{n}</MemoryRouter></TipProvider>);
beforeEach(() => {
  STATUS = { gate: 'x', confirm_s: 120, active: { rules: [R('aaaaaa01')], tx: 't1', by: 'admin', at: 1 }, pending: null, hooks: { input: { present: true, after_handle: 5 } } };
});

describe('Regras do painel', () => {
  it('lista as regras ativas em linguagem humana e explica a proteção', () => {
    ui(<ManagedRules />);
    expect(within(screen.getByTestId('managed-list')).getByText('udp 1196 entrando por enp3s0')).toBeInTheDocument();
    expect(screen.getByText(/volta sozinha em 120 s/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Revisar e aplicar/ })).toBeDisabled();        // sem rascunho
    expect(screen.getByText('desfeito automaticamente (sem confirmação)')).toBeInTheDocument();
  });

  it('remover vira rascunho; descartar volta ao que está aplicado', () => {
    ui(<ManagedRules />);
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
    expect(screen.getByText('rascunho não aplicado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Revisar e aplicar/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar rascunho' }));
    expect(screen.getByTestId('managed-list')).toBeInTheDocument();
  });

  it('descreve redirecionamento de porta', () => {
    expect(describeRule(R('x', { kind: 'PORT_FWD', proto: 'tcp', dport: ['8443'], to_addr: '172.16.0.18', to_port: '443', src: ['1.2.3.4'] })))
      .toBe('tcp 8443 chegando por enp3s0 de 1.2.3.4 → 172.16.0.18:443');
  });
});

describe('Barra global de confirmação', () => {
  it('mostra contagem regressiva e confirma/desfaz o tx pendente', () => {
    vi.useFakeTimers();
    STATUS.pending = { tx: 'abcdef012345', by: 'admin', at: Date.now() / 1000, deadline: Date.now() / 1000 + 90, remaining_s: 90, rules: [], reason: 'teste', changes: [{ op: 'ADD', id: 'x' }] };
    ui(<PendingChangeBar />);
    expect(screen.getByTestId('countdown').textContent).toBe('01:30');
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByTestId('countdown').textContent).toBe('01:20');
    fireEvent.click(screen.getByRole('button', { name: /Confirmar/ }));
    expect(confirm).toHaveBeenCalledWith('abcdef012345');
    fireEvent.click(screen.getByRole('button', { name: /Desfazer agora/ }));
    expect(rollback).toHaveBeenCalledWith('abcdef012345');
    vi.useRealTimers();
  });

  it('sem pendência não aparece', () => {
    ui(<PendingChangeBar />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mmss(125)).toBe('02:05');
  });
});
