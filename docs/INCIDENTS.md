# Incidentes do projeto (registro honesto)

## INC-001 — Autoload de módulos de kernel pela validação de sintaxe (2026-11-21 16:12:10 -04)

| Campo | Valor |
|---|---|
| Causa | `unshare --net nft -c -f <candidate>` validando o ruleset do LAB. Mesmo em namespace descartável e em modo *check*, o kernel carrega os módulos das expressões usadas (`reject`, `limit`). |
| Módulos | `nft_reject_inet`, `nft_reject`, `nf_reject_ipv4`, `nf_reject_ipv6`, `nft_limit` (evidência: ctime em `/sys/module/*` = 16:12:10, único evento nesse instante) |
| Regra violada | Prompt Mestre v4 §6 (proibido carregar módulo). A regra chegou depois do evento, mas é registrada mesmo assim. |
| Impacto no dataplane | Nenhum observável: nenhuma regra de produção referencia esses módulos (`refcnt` 0 em `nft_reject_inet` e `nft_limit`; os demais presos apenas por eles). Ruleset, rotas, interfaces, tc e sysctl: hashes idênticos à baseline. |
| Ação | **Nenhum `rmmod`** (também proibido e com risco próprio). Os módulos deixam de existir no próximo reboot. |
| Prevenção | `fwcontrol/kmod_guard.py`: toda operação `nft` em namespace verifica antes se os módulos necessários já estão carregados e se recusa (`HARD_STOP_MODULE_REQUIRED`) quando falta algum. A baseline v4 inclui `/proc/modules`. |
| Classificação | Mutação de estado do kernel, **não** do firewall. Contabilizada separadamente: `KERNEL_MODULE_CHANGES_BY_PROJECT = 5` (inativos). |

## INC-002 — Pacote 0.1.2 instalado com 1 teste falhando (2026-11-21 ~18:00 -04)

| Campo | Valor |
|---|---|
| Causa | comandos `pytest; build; install` encadeados com `;` em vez de `&&` |
| Teste que falhou | `test_install_scripts_never_touch_network` — o postinst 0.1.2 usava `systemctl restart "$u"` (unidade em variável, não verificável) |
| Impacto | somente serviços do produto; o laço iterava apenas units `fw-control-*`. Firewall/rede/serviços operacionais: nenhum (fingerprint pós-instalação: só o listener autorizado 127.0.0.1:8744) |
| Ação | 0.1.3 com nomes literais; instalação passou a ser condicionada (`pytest && build && apt-get -s ... && install`) |
