// REQ P0-02 / P0-03 / E-01 / E-02: acct OFF => ranking por sessões, "Por bytes" indisponível, bytes N/A (nunca "0 B").
import { render, screen, within } from '@testing-library/react';
import type { Accounting, TopResp } from '../../../api/types';
import { ctBytes } from '../../../lib/format';
import { TopRanking } from '../IntelPage';

const OFF: Accounting = {
  state: 'OFF', source: 'sysctl', sysctl_value: '0', bytes_available: false, sessions_available: true,
  flows_with_counters: 0, flows_sampled: 3,
  message: 'Bytes indisponíveis: contabilização de bytes do conntrack está desabilitada no host.',
};
const ON: Accounting = { ...OFF, state: 'ON', sysctl_value: '1', bytes_available: true, flows_with_counters: 3, message: null };

const resp = (acct: Accounting, metric: 'sessions' | 'bytes'): TopResp => ({
  by: 'src', metric_requested: metric, metric, accounting: acct, warning: acct.message,
  metrics_available: acct.bytes_available ? ['sessions', 'bytes'] : ['sessions'],
  items: [
    { key: '192.0.2.10', sessions: 2, bytes: acct.bytes_available ? 91100 : null },
    { key: '192.0.2.20', sessions: 1, bytes: acct.bytes_available ? 270 : null },
  ],
});

describe('conntrack accounting truth', () => {
  it('ctBytes never renders 0 B for unknown', () => {
    expect(ctBytes(null)).toBe('N/A');
    expect(ctBytes(undefined)).toBe('N/A');
    expect(ctBytes(0)).toBe('0 B'); // zero REAL continua zero
  });

  it('acct OFF: aviso, ranking por sessões, bytes indisponível e N/A', () => {
    render(<TopRanking d={resp(OFF, 'sessions')} />);
    expect(screen.getByTestId('accounting-notice')).toHaveTextContent('contabilização de bytes do conntrack está desabilitada');
    expect(screen.getByRole('button', { name: 'Por sessões' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Por bytes \(indisponível\)/ })).toBeDisabled();
    const table = screen.getByRole('table');
    expect(within(table).getAllByText('N/A')).toHaveLength(2);
    expect(within(table).queryByText(/^0 B$/)).toBeNull();
  });

  it('acct ON: sem aviso e ranking por bytes disponível', () => {
    render(<TopRanking d={resp(ON, 'bytes')} />);
    expect(screen.queryByTestId('accounting-notice')).toBeNull();
    expect(screen.getByRole('button', { name: 'Por bytes' })).toBeEnabled();
    expect(within(screen.getByRole('table')).getByText(/^(88[.,]9|89) KiB$/)).toBeInTheDocument();
  });
});
