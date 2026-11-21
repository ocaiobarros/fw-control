# PRODUCTION-ADOPTION-GATE

**Estado global: `ADOPTION_NOT_AUTHORIZED`** · Modo do produto: `OBSERVE_ONLY`

## Gates granulares (independentes; nenhum liberado)

| Gate | Estado | Pré-requisitos mínimos |
|---|---|---|
| VPN_CLIENT_LIFECYCLE (1º candidato) | NOT_AUTHORIZED | modelo + dry-run idêntico ao procedimento atual + comparação + testes + rollback + autorização |
| FIREWALL_POLICY | NOT_AUTHORIZED | importer + round-trip semântico + candidate + simulador + renderer atômico + commit-confirmed + lockout tests + LAB qualification + resolução do OWNERSHIP_CONFLICT |
| NAT_POLICY | NOT_AUTHORIZED | idem FIREWALL_POLICY + testes NAT (RFC 4787/5382/5508) |
| ROUTING | NOT_AUTHORIZED | modelo de policy routing (Tailscale tabela 52) + LAB |
| QOS | NOT_AUTHORIZED | LAB externo de carga |
| XDP_PROTECTION | NOT_AUTHORIZED | LAB externo + benchmark RFC 9411 |
| SERVICES_CONTROL | NOT_AUTHORIZED | — |

## Garantias técnicas
- O binário de escrita (`fw-control-broker-write`) **não é empacotado** para o host real (só no pacote de LAB `fw-control-lab`).
- `backend/fwcontrol/gate.py`: `ADOPTION_AUTHORIZED = False` e `GATES` todos `False`. A API responde
  `403 ADOPTION_NOT_AUTHORIZED` (application/problem+json) a qualquer pedido de apply com target diferente de LAB.
- Mudar qualquer gate exige uma nova missão autorizada que altere este documento e o código, com revisão de duas pessoas.
