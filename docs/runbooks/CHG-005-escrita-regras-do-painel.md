# CHG-005 — Escrita no firewall de produção: Regras do painel

**Autorização:** owner, 2026-12-02 ("pode seguir com a escrita no firewall"; opção "Sim, com proteção").
**Escopo autorizado:** regras de firewall e redirecionamento de portas (NAT) pela web. Rotas/links: etapa seguinte (não ligado).

## Como funciona
| Peça | O quê |
|---|---|
| Chains do painel | `ip mooo_input fwc_input` (entrada), `ip mooo_emerg fwc_forward` (passagem), `ip fwcontrol prerouting` (DNAT) |
| Desvio | 1 regra `jump fwc_* comment "fwc:hook"` logo após `ct state invalid drop` de cada base chain |
| Identidade | toda regra do painel tem `comment "fwc:m:<id>"` |
| Aplicação | `fw-control-apply-helper` (root, só CAP_NET_ADMIN, sem rede IP): guarda de módulos (INC-001) → `nft -c` → `nft -f` (1 transação) → verificação |
| Desfazer automático | `systemd-run --on-active=120` armado ANTES de aplicar; sem armar, não aplica. Confirmar desarma. |
| Persistência | `fw-control-rules.service` (PartOf/WantedBy inframais-rede) reaplica após os scripts recriarem as tabelas; `fw-control-rules-guard.timer` confere a cada minuto |
| Estado | `/var/lib/fw-control-apply/{active,pending}.json`, `log.jsonl` |
| Painel | Firewall → **Regras do painel**; barra global com contagem/Confirmar/Desfazer; ação exige `policy.apply` + reautenticação (senha+TOTP); auditado |

Limite: o painel só **acrescenta** regras nas chains dele. Não edita nem remove regras dos scripts da InfraMais, do Tailscale ou das VPNs.

## Prova em produção (2026-12-02)
- 15:05:02 aplicado `BLOCK_IN 192.0.2.1` (TEST-NET, sem efeito) sem confirmar → 15:07:02 desfeito pelo temporizador (`RESTORED`).
- Aplicar + confirmar (temporizador desarmado) + remover + confirmar: OK. Estado final: painel vazio; chains vazias + desvios presentes (sem efeito no tráfego).
- VPN PIDs 1032/1205211 inalterados; inframais-rede NÃO foi reiniciado.

## Desfazer tudo (manual, se necessário)
`systemctl disable --now fw-control-rules-guard.timer fw-control-apply-helper.socket fw-control-rules.service` e, para retirar a estrutura:
`nft delete rule ip mooo_input input handle <h do fwc:hook>`; idem em `mooo_emerg emerg_fwd`; `nft delete chain ip mooo_input fwc_input`;
`nft delete chain ip mooo_emerg fwc_forward`; `nft delete table ip fwcontrol`. (Ou simplesmente reiniciar o inframais-rede com a guarda desligada.)
