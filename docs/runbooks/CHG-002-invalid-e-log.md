# CHG-002 — C-FW-02 (INVALID no forward) e C-LOG-01 (rate limit do log WAN)

**Autorização:** owner, 2026-11-21 ("corrija os achados C-FW-02 e C-LOG-01"; confirmou o diff exato: "Sim, aplicar as duas").
**Primeira mutação do firewall de produção feita por esta sessão.** Aplicada manualmente, fora do produto (o produto continua
OBSERVE_ONLY / ADOPTION_NOT_AUTHORIZED; o broker de escrita não está instalado).

## Mudança
| Achado | Tabela/chain (dono) | Antes | Depois |
|---|---|---|---|
| C-FW-02 | `ip mooo_emerg / emerg_fwd` (lan-emergencia.sh) | sem tratamento de INVALID | `ct state invalid counter drop comment "fwc:C-FW-02"` logo após established,related |
| C-LOG-01 | `ip mooo_input / input` (mooo-input-fw.sh) | `iifname "enp3s0" counter log ... drop` | `... limit rate 10/second burst 20 packets log ...` + `iifname "enp3s0" counter drop` |

Veredito da WAN inalterado (tudo continua bloqueado); só o volume de LOG ficou limitado.

## Execução (20261121T191204)
1. Análise: única rota = default pela WAN (sem roteamento assimétrico); `tcp_be_liberal=0`, `tcp_loose=1`; conntrack invalid ≈ 325k em 29,5 dias (RST/FIN tardios).
2. `nft -c` + kmod_guard: nenhum módulo novo (nft_ct, nft_limit e nft_log já carregados; lsmod 142 → 142).
3. Watchdog `systemd-run --on-active=300 chg002-rollback.sh` armado ANTES do apply.
4. Transação única atômica (`packaging/prod-changes/chg002-apply.nft`): add position 5 / replace handle 22 / add.
5. Saúde por ~75 s: sessões LAN 215→236, conntrack estável, DNS local e gateway OK; INVALID descartados: 24 pacotes (~43 B, RST/ACK).
6. Watchdog cancelado. Scripts persistidos (backup `*.bak-fwcontrol-20261121T191204` em /usr/local/sbin) e validados (`bash -n` + `nft -c` do heredoc).
7. Snapshots PRE/POST-CHG002-20261121T191204: CHANGED só `nft_ruleset_stateless` (as 3 linhas) e `config_manifest` (os 2 scripts). Módulos, rotas, interfaces, sysctl, tc, listeners: SAME.
8. Compliance reavaliada: C-FW-02 e C-LOG-01 = PASS_OBSERVED (24 PASS, 7 N/A, 1 UNKNOWN, 0 desvios).

## Reverter
- Em execução: `/root/fw-discovery/chg002-rollback.sh` (acha as regras pelo comentário `fwc:`; cópia em packaging/prod-changes/).
- Persistência: restaurar `/usr/local/sbin/lan-emergencia.sh.bak-fwcontrol-20261121T191204` e `/usr/local/sbin/mooo-input-fw.sh.bak-fwcontrol-20261121T191204`.
- Não reexecutar `lan-emergencia.sh` só para isto (ele também reinicia o dhcpd); usar o rollback por handle.

## Observar nos próximos dias
`nft list chain ip mooo_emerg emerg_fwd | grep fwc:C-FW-02` — contador crescendo devagar é normal. Se algum sistema da LAN
reclamar de conexão caindo (sessão TCP longa e ociosa), verificar e, se preciso, reverter só a regra C-FW-02.
