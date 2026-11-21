import { render, screen } from '@testing-library/react';
import { StatusBadge, SourceBadge, toneOf } from '../Badge';

describe('StatusBadge', () => {
  it.each([
    ['OPERATIONAL', '✓'], ['DEGRADED', '!'], ['CRITICAL', '×'], ['UNKNOWN', '?'], ['OBSERVED', '◉'], ['CANDIDATE', '●'],
  ])('%s shows icon %s AND text (never color only)', (status, icon) => {
    render(<StatusBadge status={status} />);
    const el = screen.getByRole('status');
    expect(el).toHaveTextContent(status);
    expect(el).toHaveTextContent(icon);
  });

  it('missing status renders UNKNOWN, never a blank', () => {
    render(<StatusBadge status={null} />);
    expect(screen.getByRole('status')).toHaveTextContent('UNKNOWN');
  });

  it('maps BLOCK_APPLY to critical tone', () => {
    expect(toneOf('BLOCK_APPLY')).toBe('crit');
    expect(toneOf('POTENTIAL_DEVIATION')).toBe('warn');
  });

  it('source badges are explicit', () => {
    render(<><SourceBadge source="OBSERVED" /><SourceBadge source="CANDIDATE" /></>);
    expect(screen.getByText(/OBSERVADO/)).toBeInTheDocument();
    expect(screen.getByText(/CANDIDATO/)).toBeInTheDocument();
  });
});
