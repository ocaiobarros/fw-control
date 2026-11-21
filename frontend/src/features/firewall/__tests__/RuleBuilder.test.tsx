import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import type { ConfigDocument } from '../../../api/types';

vi.mock('../../../candidate/CandidateContext', () => ({ useCandidate: () => ({ add: vi.fn() }) }));
vi.mock('../../../candidate/useCandidateAction', () => ({ useCandidateAction: () => ({ run: vi.fn() }) }));

import { RuleBuilder } from '../RuleBuilder';

const doc = {
  zones: [{ id: 'z1', name: 'LAN', description: '', interfaces: ['lan0'], antispoof: 'OFF' }],
  address_objects: [{ id: 'a1', name: 'Financeiro-LAN', kind: 'NETWORK', value: '10.10.0.0/24', description: '' }],
  address_groups: [], services: [], service_groups: [],
} as unknown as ConfigDocument;

describe('RuleBuilder', () => {
  it('shows FROM/SOURCE/TO/DESTINATION/SERVICE/ACTION', () => {
    render(<RuleBuilder initial={null} doc={doc} done={() => undefined} />);
    for (const label of [/FROM/, /SOURCE/, /TO \(zonas/, /DESTINATION/, /SERVICE/, /ACTION/]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
  });
  it('explains DROP vs REJECT when DROP is chosen', async () => {
    render(<RuleBuilder initial={null} doc={doc} done={() => undefined} />);
    await userEvent.click(screen.getByLabelText(/Descartar \(DROP\)/));
    expect(screen.getByText(/DROP descarta silenciosamente/)).toBeInTheDocument();
  });
  it('object picker finds by partial text', async () => {
    render(<RuleBuilder initial={null} doc={doc} done={() => undefined} />);
    await userEvent.type(screen.getByLabelText(/SOURCE \(objetos\)/), 'finance');
    expect(screen.getByRole('option', { name: /Financeiro-LAN/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /\+ Criar objeto/ })).toBeInTheDocument();
  });
});
