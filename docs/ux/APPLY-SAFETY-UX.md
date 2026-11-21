# APPLY-SAFETY-UX

1. **Barra do candidato (fixa):** "● N alterações pendentes", rascunho salvo/erro, revisão, DRIFT quando o host mudou desde a criação; [Descartar] [Revisar] [Aplicar].
2. **Revisar:** diff HUMANO/TÉCNICO, validação (achados com explicação), nftables renderizado (Avançado).
3. **Modal de Apply:** mudanças, impacto por domínio, risco (LOW…CRITICAL com motivos), caminhos de gerência (cliente web, sessões SSH,
   decisão de lockout por caminho), break-glass, motivo obrigatório, rollback automático (30/60/120/300 s).
   - `BLOCK_APPLY` → "Esta configuração removeria todos os caminhos conhecidos de gerenciamento. Apply bloqueado."
   - `HIGH_RISK`/`UNVERIFIED`/risco HIGH+ → confirmação reforçada (checkbox).
   - Four-eyes: resposta `APPROVAL_REQUIRED` → [Solicitar aplicação]; caixa de Aprovações com diff, risco e comentários (solicitante ≠ aprovador).
4. **Alvo:** só LAB (`lab:fwc-lab-fw`). Botão de produção permanentemente desabilitado ("Aplicação ao host ainda não foi autorizada para este módulo.").
5. **Progresso:** timeline PRECHECK → … → WAITING_CONFIRMATION → COMMITTED / ROLLING_BACK → RESTORED, renderizada **apenas** a partir da resposta do
   backend; falha mostra "CONFIGURAÇÃO NÃO APLICADA", motivo e estado atual. Countdown com [Confirmar configuração]/[Rollback agora]
   aparece só quando o backend reporta WAITING_CONFIRMATION (watchdog independente do browser/API).
6. **Conflitos:** If-Match com a revisão; 409 CONFLICT abre diálogo e nada é sobrescrito. 409 DEPENDENCY lista dependentes.
7. **Undo:** antes do apply, desfazer reordenação no próprio modal; após commit, "reverter" = clonar versão anterior como NOVO candidato (Histórico).
