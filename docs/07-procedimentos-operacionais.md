# 07 — Procedimentos operacionais existentes (como estão, sem alterações)

| Procedimento | Como é feito hoje |
|---|---|
| Subir rede/firewall no boot | `inframais-rede.service` → `lan-emergencia.sh enp4s0`, `wifi-vlans.sh`, `ExecStartPost=mooo-input-fw.sh` |
| Parar | `ExecStop=lan-emergencia.sh parar` (mata dhcpd, apaga `mooo_emerg`, remove 172.16.0.1/23) |
| Mudança de regra | editar o script e reiniciar o serviço (`nft delete table` + recriação: **não atômico**) |
| Desfazer filtro de input | `nft delete table ip mooo_input; nft delete table ip6 mooo_input6` + remover drop-in |
| Usuário VPN | `mooo-vpn criar|revogar <nome>` ou o painel mooo-vpn (ver 05-vpn.md). Os scripts `novo-usuario-vpn.sh`/`revogar-usuario-vpn.sh` são legado inoperante |
| Cutover planejado | `/opt/mooo-cutover/cutover-inframais.sh`, `rollback-inframais.sh`, `testes-pos-cutover-inframais.sh` |
| Banimento SSH | fail2ban automático |

> ⚠ `systemctl restart inframais-rede` também reinicia o dhcpd e recria tabelas; há uma janela curta sem filtro de forward.
