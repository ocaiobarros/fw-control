import { useQueryClient } from '@tanstack/react-query';
import { Button, Modal } from '../design-system';
import { useCandidate } from './CandidateContext';

/** 409 CONFLICT (If-Match): another session changed the candidate (§479). Never overwrite silently. */
export function ConflictDialog() {
  const { conflict, clearConflict, configId } = useCandidate();
  const qc = useQueryClient();
  return (
    <Modal
      open={!!conflict}
      onClose={clearConflict}
      title="Conflito de edição"
      footer={
        <Button
          variant="primary"
          onClick={() => {
            void qc.invalidateQueries({ queryKey: ['config', configId] });
            clearConflict();
          }}
        >
          Recarregar o candidato
        </Button>
      }
    >
      <p>Outra sessão alterou este candidato (revisão atual: {String(conflict?.problem.current_revision ?? '?')}). Sua alteração NÃO foi gravada.</p>
      <p className="small muted">Recarregue, revise o diff e repita a alteração se ainda fizer sentido.</p>
    </Modal>
  );
}
