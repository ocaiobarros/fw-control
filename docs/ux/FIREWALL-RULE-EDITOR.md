# FIREWALL-RULE-EDITOR

- Lista ordenada com número da regra, handle de arrastar (dnd-kit, teclado incluso) → modal ANTES × DEPOIS → grava como CANDIDATE ORDER CHANGE.
- Badges por regra a partir da última validação: SHADOWED, DUPLICATE, REDUNDANT, OVERLAP, MANAGEMENT_LOCKOUT (tooltip com explicação).
  "hits: sem dados" até existir configuração aplicada (nunca 0).
- **Rule builder**: FROM (zonas, incluindo SELF) / SOURCE (objetos) / TO / DESTINATION / SERVICE / ACTION; object picker com busca parcial
  e "+ Criar objeto" inline; explicação DROP × REJECT; RATE_LIMIT com taxa/burst; log limitado; classe de QoS.
- Modo cards (FROM ↓ SERVICE → TO, ✓/×) para usuários menos técnicos.
- Aba Observado: ruleset real agrupado por dono; regras OPAQUE somente leitura; Avançado mostra handle/hook/prioridade/confiança.
- Simulador (candidato) com caminho animado e "Por que passou/bloqueou?" (produção observada, base chains por prioridade/dono, incerteza explícita).
