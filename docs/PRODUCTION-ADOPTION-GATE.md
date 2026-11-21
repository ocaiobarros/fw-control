# PRODUCTION-ADOPTION-GATE

**Estado: `ADOPTION_NOT_AUTHORIZED`**

Nenhuma operação de escrita contra o firewall real está implementada no broker. Os alvos de escrita são
validados contra o padrão `^fwc-lab-[a-z0-9-]{1,32}$` (namespaces de LAB). A constante
`ADOPTION_AUTHORIZED = False` em `backend/fwcontrol/gate.py` é verificada pela API, pelo broker e pela UI;
o botão "Aplicar ao firewall atual" fica desabilitado e a API responde `403 ADOPTION_NOT_AUTHORIZED`.

## Pré-requisitos para uma futura liberação (todos obrigatórios)
1. Autorização escrita do owner, com janela de manutenção e acesso de console fora de banda.
2. Resolução do FIREWALL_OWNERSHIP_CONFLICT (decisão por gerenciador: absorver / coexistir / desativar).
3. Round-trip semântico PASS para 100% das regras gerenciadas; OPAQUE preservado.
4. LAB-QUALIFICATION PASS (firewall, NAT, rollback, commit-confirmed, failure injection).
5. Plano de rollback testado e last-known-good capturado.
6. Uma nova missão que altere este documento **e** o código do gate, com revisão de duas pessoas.
