# CHG-008 — Correções da auditoria de segurança (2026-12-04)

Aprovado pelo owner ("corrige todos"). Executado por ti.claude. Supabase/PostgreSQL/ClickHouse: não existem neste host
(banco real = SQLite em /var/lib/fw-control, 0600, consultas parametrizadas).

## 1. Contas de QA SUPER_ADMIN desativadas
- `qa-browser` (sem MFA, senha desconhecida) e `qa-browser2` → `disabled=1`; sessões revogadas (1 + 38).
- Auditoria: 2 eventos `user.update` (actor ti.claude, source_ip local-cli); `verify` = ok.
- Backup antes: `/var/lib/fw-control/control-antes-qa-off-20261204.db` (0600).
- Reverter: `UPDATE users SET disabled=0 WHERE username IN (...)` como fw-control (não recomendado).

## 2. VPN AD (UDP 1195) via Freeway com IP real do cliente
Problema: o src-nat no MikroTik fazia todo cliente chegar como 10.255.255.1 → o fail2ban não via o atacante e 5 erros de
qualquer pessoa bloqueariam o caminho Freeway inteiro. Além disso o filtro do fail2ban NUNCA casou (desde 2026-11-21):
o backend systemd entrega `host tag[pid]: msg` e o regex era ancorado em `^ip=`.

Mudanças (nesta ordem, sem queda — não havia cliente conectado):
1. Painel: regra `vpnad1195mkt` passou a aceitar qualquer origem em enp1s0 UDP 1195 (tx a5c2ea2d3172, confirmada).
2. `/etc/systemd/system/inframais-vpnad-retorno.service` (oneshot, habilitado): `ip rule` 5310/5311
   `iif lo ipproto udp sport 1195` → main (suppress_prefixlength 0) e depois tabela 202 (link 2).
   LAN/VPN continuam na main; Tailscale na tabela 52 (prioridade 5270, antes). 1194 inalterado.
3. MikroTik: regra srcnat "fw-inframais VPN AD 1195 (retorno pelo /30)" **desabilitada** (não removida).
   Backup: `antes-fw-inframais-auditoria-20261204.rsc` no MikroTik. A do 1194 continua (VPN por certificado, sem fail2ban).
4. `/etc/fail2ban/filter.d/openvpn-auth-ad.conf` com `common.conf` + `%(__prefix_line)s`; backup `.bak-auditoria-20261204`;
   `fail2ban-client reload openvpn-auth-ad` (sshd intocado).

Prova: cliente OpenVPN no próprio firewall → 177.105.243.117:1195 → AUTH_FAILED recebido; log `ip=206.0.27.210 NEGADO`;
fail2ban `Found 206.0.27.210`.

ATENÇÃO: se o 1195 passar a entrar também pelo link principal (encaminhamento no roteador → 192.168.0.36), as respostas
iriam pelo link 2 e quebrariam. Nesse caso a solução correta é `multihome` no infra-ad.conf (exige janela combinada).

Reverter (nesta ordem): MikroTik `/ip firewall nat enable [find comment="fw-inframais VPN AD 1195 (retorno pelo /30)"]`;
`systemctl disable --now inframais-vpnad-retorno.service`; painel: `vpnad1195mkt` src 10.255.255.1.

## 3. Credenciais — ação do owner (não feita pelo agente)
Trocar: senha do `caio@mKT` no MikroTik (foi enviada no chat); senhas root das VPS em `/root/credvpshostinger.txt`
(texto puro). A senha nova precisa ser escolhida e guardada pelo owner.

## 4. Four-eyes — não ligado
`FWC_FOUR_EYES` só vale para o apply de candidatos ao LAB; o apply de produção (painel/rotas) não consulta essa flag.
Ligar não muda nada hoje; exigir aprovação no caminho de produção é mudança de código (decisão do owner).
