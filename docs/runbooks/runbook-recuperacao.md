# Runbook de recuperação

| Sintoma | Ação | Impacto no firewall |
|---|---|---|
| UI/API fora | `systemctl status fw-control-api`; `journalctl -u fw-control-api` | nenhum (dataplane independente) |
| Collector parado / dados antigos | `systemctl restart fw-control-collector` (serviço do produto) | nenhum |
| "DRIFT DETECTED" | alguém alterou o firewall fora do produto; compare (`tools/fw-snapshot compare`) e investigue | — |
| Senha do admin perdida | conta break-glass + códigos de recuperação; em último caso, novo usuário via CLI local (auditado) | nenhum |
| DB corrompido | `fw-control-admin db-check`; restaurar backup em `/var/lib/fw-control/control.db` com o serviço parado | nenhum |
| Disco abaixo da reserva | analytics é descartado automaticamente (INGEST_GAP); libere espaço | nenhum |
| Remover o produto | `apt purge fw-control` | nenhum |

Regra: nenhum procedimento deste runbook executa nft/iptables/ip/tc/sysctl na produção.
