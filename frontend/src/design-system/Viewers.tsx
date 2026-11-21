import { useState } from 'react';
import type { HumanDiffLine } from '../api/types';

/** DiffViewer: HUMAN (intent-level) and TECHNICAL (rendered config) modes (§376-378). Read-only by default. */
export function DiffViewer({ human, technical }: { human: HumanDiffLine[]; technical: string }) {
  const [mode, setMode] = useState<'HUMAN' | 'TECHNICAL'>('HUMAN');
  return (
    <div className="col">
      <div className="row" role="group" aria-label="Modo do diff">
        <button type="button" className={`btn sm ${mode === 'HUMAN' ? 'primary' : ''}`} aria-pressed={mode === 'HUMAN'} onClick={() => setMode('HUMAN')}>
          Humano
        </button>
        <button type="button" className={`btn sm ${mode === 'TECHNICAL' ? 'primary' : ''}`} aria-pressed={mode === 'TECHNICAL'} onClick={() => setMode('TECHNICAL')}>
          Técnico
        </button>
      </div>
      {mode === 'HUMAN' ? (
        human.length ? (
          <div className="table-wrap">
            {human.map((l, i) => (
              <div key={i} className={`diff-line ${l.op === '+' ? 'add' : l.op === '-' ? 'del' : 'mod'}`}>
                {l.text}
                {l.old_order && l.new_order && (
                  <div className="small">
                    Antes: {l.old_order.join(' → ')}
                    <br />
                    Depois: {l.new_order.join(' → ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="empty">Nenhuma alteração em relação à base.</div>
        )
      ) : (
        <CodeViewer text={technical || '# sem diferenças no ruleset renderizado'} diff />
      )}
    </div>
  );
}

export function CodeViewer({ text, diff = false, label = 'Código' }: { text: string; diff?: boolean; label?: string }) {
  if (!diff)
    return (
      <pre className="code" aria-label={label} tabIndex={0}>
        {text}
      </pre>
    );
  return (
    <div className="table-wrap" style={{ maxHeight: 520 }} aria-label={label} tabIndex={0}>
      {text.split('\n').map((l, i) => (
        <div key={i} className={`diff-line ${l.startsWith('+') && !l.startsWith('+++') ? 'add' : l.startsWith('-') && !l.startsWith('---') ? 'del' : ''}`}>
          {l || ' '}
        </div>
      ))}
    </div>
  );
}
