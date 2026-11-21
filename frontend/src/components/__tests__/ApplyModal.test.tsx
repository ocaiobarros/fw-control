import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import type { ReactNode } from 'react';

const riskState = { decision: 'OK' as string, level: 'LOW' as string };
vi.mock('../../api/config', () => ({
  useRisk: () => ({
    isLoading: false, error: null, refetch: vi.fn(),
    data: { risk: { level: riskState.level, score: 0, reasons: [], changes: 1 }, management: { web_client: '127.0.0.1', ssh_sessions: 1, lockout: { decision: riskState.decision, paths: [] }, break_glass: 'console' } },
  }),
  useDiff: () => ({ data: { pending_changes: 1, human: [{ op: '+', collection: 'policies', text: '+ Adicionada regra x' }], technical: '' } }),
  useValidate: () => ({ mutate: vi.fn(), isPending: false }),
  applyConfig: vi.fn(),
  requestApply: vi.fn(),
}));
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ can: () => true }) }));

import { ApplyModal } from '../ApplyModal';

const wrap = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe('ApplyModal', () => {
  it('production apply is ALWAYS disabled', () => {
    wrap(<ApplyModal configId="c1" open onClose={() => undefined} />);
    expect(screen.getByRole('button', { name: /firewall de produção/i })).toBeDisabled();
  });
  it('requires a reason before applying to the LAB', () => {
    wrap(<ApplyModal configId="c1" open onClose={() => undefined} />);
    expect(screen.getByRole('button', { name: /Aplicar com proteção/i })).toBeDisabled();
  });
  it('BLOCK_APPLY blocks with the exact message', () => {
    riskState.decision = 'BLOCK_APPLY';
    wrap(<ApplyModal configId="c1" open onClose={() => undefined} />);
    expect(screen.getAllByText(/removeria todos os caminhos conhecidos de gerenciamento/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Aplicar com proteção/i })).toBeDisabled();
    riskState.decision = 'OK';
  });
  it('HIGH_RISK requires reinforced confirmation', () => {
    riskState.decision = 'HIGH_RISK';
    wrap(<ApplyModal configId="c1" open onClose={() => undefined} />);
    expect(screen.getByLabelText(/Entendo o risco/i)).toBeInTheDocument();
    riskState.decision = 'OK';
  });
});
