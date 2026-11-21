# FIREWALL_OWNERSHIP

**Classificação: `MULTIPLE_MANAGERS` → `FIREWALL_OWNERSHIP_CONFLICT`** (registrado; nenhuma consolidação feita).

| # | Gerenciador | Classe | Objetos | Persistência / gatilho |
|---|---|---|---|---|
| 1 | inframais-rede.service → `lan-emergencia.sh`, `wifi-vlans.sh`, `mooo-input-fw.sh` | CUSTOM_SCRIPT | `ip mooo_emerg`, `ip mooo_wifi`, `ip mooo_input`, `ip6 mooo_input6` | boot (oneshot, After=network-online) |
| 2 | tailscaled (NetfilterMode=2) | APPLICATION (via IPTABLES_NFT) | `ip/ip6 filter|nat|mangle` chains `ts-*` + regras de policy routing 52xx | start do daemon / mudanças de prefs |
| 3 | fail2ban (`banaction=nftables`) | APPLICATION (NATIVE_NFTABLES) | tabela dinâmica `inet f2b-table` (ausente na coleta = sem ban ativo) | sob demanda |

Gerenciadores **dormentes** (não ativos, mas com capacidade de assumir/apagar):

| Gerenciador | Risco |
|---|---|
| nftables.service + /etc/nftables.conf | `flush ruleset` — apaga 1, 2 e 3 |
| ufw.service (ENABLED=no) | se habilitado, injeta chains iptables-nft concorrentes |
| atualiza-ip-publico.sh | escreve em `ip mooo_nat` (inexistente) |
| link-watch-inframais.sh | altera rota default e `ip rule` |
| emergencia-inframais.sh, /opt/mooo-cutover/cutover-inframais.sh | carregam rulesets alternativos |

## Regras para o FIREWALL CONTROL

1. O produto **não** é um gerenciador nesta fase. Ele não cria tabelas no namespace de produção.
2. Na futura adoção, cada gerenciador precisa de decisão explícita do owner: absorver (modelo canônico),
   coexistir (tabela própria `inet fwcontrol` com prioridade documentada) ou desativar.
3. Tabelas Tailscale e fail2ban devem permanecer **OPAQUE/UNMANAGED** por padrão.
4. Qualquer apply futuro usa transação única `nft -f` sobre tabela própria, nunca `flush ruleset`.
