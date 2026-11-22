// P0-07 / A-01: diff semântico (antes/depois por objeto), sem JSON cru; ausência de BEFORE explicada.
import { render, screen } from '@testing-library/react';
import { DiffView } from '../DiffView';

describe('DiffView', () => {
  it('mostra regras removidas/adicionadas por objeto e reordenação', () => {
    render(<DiffView diff={{ added_objects: [], removed_objects: [], reordered_objects: ['ip mooo_input/input'],
      added_rules: [{ object: 'ip mooo_input/input', rule: 'tcp dport 2222 accept' }], removed_rules: [{ object: 'ip mooo_input/input', rule: 'tcp dport 22 accept' }] }} />);
    expect(screen.getByText('− tcp dport 22 accept')).toBeInTheDocument();
    expect(screen.getByText('+ tcp dport 2222 accept')).toBeInTheDocument();
    expect(screen.getByText(/regras reordenadas em ip mooo_input\/input/)).toBeInTheDocument();
  });
  it('explica quando o BEFORE não existe', () => {
    render(<DiffView diff={null} />);
    expect(screen.getByText(/BEFORE indisponível/)).toBeInTheDocument();
  });
});
