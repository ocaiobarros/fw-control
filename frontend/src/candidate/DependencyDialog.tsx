import { Button, Modal } from '../design-system';
import type { DependencyBlock } from './useCandidateAction';

export function DependencyDialog({ deps, onClose }: { deps: DependencyBlock | null; onClose: () => void }) {
  return (
    <Modal open={!!deps} onClose={onClose} title="Exclusão bloqueada por dependências" footer={<Button onClick={onClose}>Entendi</Button>}>
      <p>Este item é usado por:</p>
      <ul>{deps?.dependents.map((d) => <li key={d}>{d}</li>)}</ul>
      <p className="small muted">Resolva as dependências (edite ou remova os itens acima) antes de excluir. Nenhuma alteração foi feita.</p>
    </Modal>
  );
}
