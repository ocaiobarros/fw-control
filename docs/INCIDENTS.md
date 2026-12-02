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

## EXT-001 — mudança externa durante a janela de instalação 0.1.12 (2026-11-21 22:41–22:43 -04)
- Fingerprint `PRE-0.1.12-20261121T224137` × `POST-0.1.12-20261121T224310`: CHANGES DETECTED.
- Análise: 100% da diferença é a remoção da instância OpenVPN de teste `teste-ad` (tun9, 192.168.59.0/24, gerência 127.0.0.1:11940):
  `/etc/openvpn/server/teste-ad.conf` removido, `/usr/local/sbin/aplicar-vpn-ad.sh` criado (22:41:58), sysctls/qdisc/rotas de tun9 ausentes.
- Autor: sessão SSH root aberta às 22:39:54 (não originada pelo FIREWALL CONTROL). A instalação 0.1.12 só substituiu arquivos do pacote
  e reiniciou serviços fw-control-*. Nada foi revertido (mudança de terceiro). PRODUCTION_MUTATIONS do produto: 0.

## CHG-003 — VPN infra-ad (login AD) aplicada com aprovação do owner (2026-11-21 22:52 -04)
Ver docs/runbooks/VPN-AD-infra-ad.md. Fingerprint PRE-VPNAD-20261121T225225 × POST-VPNAD-*: mudanças restritas a tun1/192.168.51.0/24, listeners 1195/7506,
3 regras nft `fwc:vpn-ad`, jail fail2ban e arquivos listados. infra (1194) inalterada. Módulos de kernel: inalterados.

## EXT-002 — mudanças externas após CHG-003 (2026-11-21, antes de 23:59 -04)
- Fingerprint POST-VPNAD-* × FINAL-*: só `config_manifest` — PKI `index.txt` e `infra-crl.pem` alterados (revogação de certificado) e
  `/usr/local/sbin/aplicar-vpn-ad.sh` removido. Feito fora do FIREWALL CONTROL (o produto não escreve na PKI); consistente com a revogação
  sugerida de `InfraMais-ad.alex.cristaldo` e a remoção do script não usado. Rede/regras/rotas/módulos: inalterados.

## CHG-004 — Criar/revogar/baixar usuários da VPN por certificado pela web (2026-11-23, autorizado pelo owner)
- Pedido do owner: "em VPN eu preciso conseguir revogar e criar novos certificados para novos usuarios na web" / "eu quero revogar e criar via web".
- Implementação: serviço novo `fw-control-vpn-pki-helper` (socket AF_UNIX root:fw-control 0660; root SEM capabilities; escrita só em
  /etc/openvpn/infra-pki, /etc/openvpn/server, /var/lib/mooo-vpn; rede só 127.0.0.1). Reusa `/usr/local/sbin/mooo-vpn` (mesmo procedimento
  usado pelo painel antigo e pela CLI: easy-rsa 3, CRL publicada, kill só da sessão revogada na gerência 7505, registro em acoes.log como
  `<usuario>@fwcontrol`). NUNCA reinicia/recarrega o OpenVPN.
- API: GET/POST /api/v1/vpn/users, POST /vpn/users/{nome}/revoke, POST /vpn/users/{nome}/profile — vpn.write + reautenticação (senha+TOTP,
  janela 15 min) + auditoria (sem conteúdo do perfil). Gate VPN_CLIENT_LIFECYCLE marcado AUTHORIZED.
- Validação antes de instalar: fluxo completo (criar → baixar → revogar → CRL) sob o MESMO sandbox systemd, numa CÓPIA da PKI com gerência
  apontada para porta vazia; cópia apagada em seguida. Produção: index.txt/CRL com hashes idênticos antes/depois da instalação 0.1.22;
  fingerprint NO UNAUTHORIZED CHANGE; PIDs da VPN 1032/1205211 inalterados. 154 testes backend, 42 frontend.
- Painel antigo (mooo-vpn-painel :9443) continua funcionando; os dois usam a mesma CA e o mesmo registro.

## CHG-005 — 2026-12-02 — Escrita no firewall de produção (Regras do painel)
Autorizado pelo owner. Chains próprias + desvio após `ct state invalid drop`; transação atômica; desfazer automático em 120 s.
Prova: teste TEST-NET desfeito sozinho (15:05:02→15:07:02) e ciclo aplicar/confirmar/remover OK. Detalhes: runbooks/CHG-005-escrita-regras-do-painel.md

## CHG-006 — 2026-12-02 — Rotas e dois links (failover) pelo painel
Autorizado pelo owner. Itens proto 250 apenas; rota do DHCP intocada. 1ª aplicação desfeita automaticamente pela verificação (bug do
filtro proto no `ip -j`, corrigido em 0.1.41 com teste). 2ª aplicação confirmada; encaminhamento idêntico em 12 casos. Link 2 sem internet
(falta NAT no MikroTik) → failover bloqueado. Detalhes: runbooks/CHG-006-rotas-e-dois-links.md
