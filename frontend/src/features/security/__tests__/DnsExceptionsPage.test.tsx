import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DnsView } from '../../../api/types';
import { TipProvider } from '../../../ui/primitives';

const { VIEW, mut } = vi.hoisted(() => ({ mut: () => ({ mutate: () => {}, isPending: false, error: null, data: undefined }), VIEW: {
  gate: 'DNS_EXCEPTIONS=AUTHORIZED', confirm_s: 120, file: '/etc/unbound/unbound.conf.d/excecoes-por-origem.conf', file_exists: true, drift: null, error: null,
  active: { doc: { exceptions: [{ id: 'helena', name: 'Helena WhatsApp', src: '172.16.1.204', domains: ['graph.facebook.com', 'star.c10r.facebook.com'] }] }, tx: null, by: 'ti.claude', at: 1 },
  views: [{ net: '172.16.1.0/24', view: 'restrito', view_first: true, blocked: ['facebook.com'] }],
} as DnsView }));
vi.mock('../../../api/observed', () => ({
  useDnsExceptions: () => ({ data: VIEW, isLoading: false, error: null, refetch: () => {} }),
  useManaged: () => ({ data: { pending: null } }),
  useDnsRecent: (src: string | null) => ({ data: src ? { src, queries: 3, blocked: [{ name: 'graph.facebook.com', zone: 'facebook.com', type: 'always_nxdomain', count: 29, last: 'Dec 11 14:43:21' }], from: 'a', to: 'b' } : undefined, isLoading: false, error: null }),
  useDnsPlan: mut, useDnsApply: mut,
}));
vi.mock('../../../auth/AuthContext', () => ({ useAuth: () => ({ can: () => true }) }));

import DnsExceptionsPage from '../DnsExceptionsPage';

describe('tela Exceções de DNS', () => {
  it('lista exceções e grupos de bloqueio; o diálogo sugere nomes bloqueados no log', () => {
    render(<TipProvider><MemoryRouter><DnsExceptionsPage /></MemoryRouter></TipProvider>);
    const card = screen.getByTestId('dnsexc-helena');
    expect(within(card).getByText('172.16.1.204')).toBeInTheDocument();
    expect(within(card).getByText('star.c10r.facebook.com')).toBeInTheDocument();
    expect(screen.getByText('172.16.1.0/24')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Nova exceção/ }));
    fireEvent.change(screen.getByPlaceholderText('ex.: 172.16.1.204'), { target: { value: '172.16.1.50' } });
    fireEvent.click(screen.getByRole('button', { name: /graph\.facebook\.com/ }));
    expect((screen.getByPlaceholderText(/graph.facebook.com/) as HTMLTextAreaElement).value).toBe('graph.facebook.com');
    expect(screen.getByRole('button', { name: 'Revisar' })).toBeDisabled();          // falta a descrição
    fireEvent.change(screen.getByPlaceholderText(/Helena/), { target: { value: 'Teste' } });
    expect(screen.getByRole('button', { name: 'Revisar' })).toBeEnabled();
  });
});
