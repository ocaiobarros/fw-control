# VPN com login do Active Directory

Aplicada em 2026-11-21 22:52–22:53 (-04) com aprovação do owner. A VPN antiga `openvpn-server@infra` (UDP 1194) **não foi alterada nem reiniciada**
(PID 1032 desde 23/10, 3 clientes antes e depois).

## Como funciona
- Todos usam o **mesmo perfil** `InfraMais-VPN-AD.ovpn` e entram com **usuário e senha do AD** (`fulano`, `fulano@grupoinframais.com.br` ou `GRUPOINFRAMAIS\fulano`).
- O firewall faz **bind LDAPS com o próprio usuário** (UPN) em `dc01-inframais.ad.grupoinframais.com.br:636` (CA `/etc/openvpn/server/ad-ca.crt`) e exige
  membro de `GG_VPN_Usuarios` (inclusive aninhado) e conta ativa. Nenhuma conta de serviço é usada para autenticar.
- Token de sessão por 8 h (`auth-gen-token 28800 external-auth`): o usuário não digita a senha de novo a cada renegociação.
- Mesmo usuário conectando de novo **derruba a sessão anterior** (sem `duplicate-cn`).

## Liberar / cortar
- **Liberar:** no AD, colocar o usuário em `CN=GG_VPN_Usuarios,OU=Grupos,DC=ad,DC=grupoinframais,DC=com,DC=br`.
- **Cortar:** desativar a conta ou tirar do grupo. Para derrubar na hora: painel FIREWALL CONTROL → VPN → **Login AD** → **Desconectar**
  (pede senha + MFA, motivo vai para a auditoria). Manual: `echo "kill <usuario>" | nc -q1 127.0.0.1 7506`.

## Logs
- Logins/recusas: `journalctl -t openvpn-auth-ad` (motivo: 52e senha/usuário, 773 trocar senha, 532 expirada, 533 desativada, 775 bloqueada, fora do grupo, AD inacessível).
- Sessões (início/fim, IP público, IP da VPN, bytes): `journalctl -t openvpn-session-ad`.
- Serviço: `journalctl -u openvpn-server@infra-ad`. Status: `/run/openvpn-server/status-infra-ad.log`.
- Painel: VPN → Login AD (conectados, histórico, relatório CSV por usuário/período). O vínculo **IP da VPN → usuário por intervalo** fica em
  `/var/lib/fw-control/observed/vpnad-events.jsonl` (cruzar com `/var/lib/unbound/consultas.log` por IP 192.168.51.x).

## O que foi criado/alterado
| Item | Detalhe |
|---|---|
| `/etc/openvpn/server/infra-ad.conf` | UDP **1195**, `tun1`, `192.168.51.0/24`, gerência 127.0.0.1:7506, status-infra-ad.log |
| `/etc/openvpn/server/infra-ad-tc.key` | tls-crypt **novo** e próprio (0600) |
| `/etc/openvpn/server/auth-infra-ad.sh` | verificação AD (nunca grava senha; arquivo temporário 0600 apagado após o `ldapsearch -y`) |
| `/etc/openvpn/server/infra-ad-session.sh` | client-connect/disconnect → syslog |
| `openvpn-server@infra-ad` | enabled + started |
| nftables (aditivo, atômico) | `mooo_input`: `iifname enp3s0 udp dport 1195 accept`, `iifname tun1 … th dport 53 accept`; `mooo_emerg/emerg_fwd`: `iifname tun1 oifname {enp4s0, enp4s0.20} accept` (comentário `fwc:vpn-ad`) |
| `/usr/local/sbin/mooo-input-fw.sh`, `lan-emergencia.sh` | mesmas linhas persistidas (backup `.bak-fwcontrol-20261121T225225`) |
| `/etc/unbound/unbound.conf.d/inframais.conf` | `access-control: 192.168.51.0/24 allow` (backup `.bak-fwcontrol-20261121T225225`), `unbound-control reload` |
| fail2ban | `filter.d/openvpn-auth-ad.conf` + `jail.d/openvpn-auth-ad.local`: 5 falhas/10 min por IP = 1 h só em UDP 1195 (ignora LAN/Tailscale) |
| `/etc/fw-control/vpn-ad/InfraMais-VPN-AD.ovpn` | perfil único (download pelo painel, auditado) |

## Para o Caio (roteador e VPS reserva)
- **Roteador de internet:** encaminhar **UDP 1195** → IP WAN do firewall (enp3s0, hoje 192.168.0.36), igual ao 1194 existente.
- **VPS reserva 157.254.54.10:** encaminhar/relay **UDP 1195** do mesmo jeito que o 1194 já é feito.
- O perfil usa `remote vpn.inframais.srv.br 1195` e `remote 157.254.54.10 1195`.

## Testes feitos (sem tocar na infra)
- Script como `nobody` contra o AD real: usuário inexistente → negado (52e); formatos `DOMINIO\user` e UPN normalizados; injeção/formato inválido e senha vazia → negados antes do AD.
- Cliente OpenVPN local (`--route-nopull --route-noexec --ifconfig-noexec`, `--dev null`) com o perfil único: TLS 1.3 + tls-crypt + certificado do servidor verificados → **AUTH_FAILED** correto e log `data=52e`.
- fail2ban: regex casa recusas de IP externo e ignora "AD inacessível".
- **Pendente (precisa de contas reais):** usuário válido do grupo, fora do grupo, precisa trocar a senha (773) e desconectar pelo painel — segunda-feira com `alex.cristaldo` (N-GIM-SUP01) ou uma conta de teste.

## Reverter
```
systemctl disable --now openvpn-server@infra-ad
/root/fw-discovery/staging-vpn-ad/nft/rollback.nft.sh          # remove só regras fwc:vpn-ad
cp -p /usr/local/sbin/mooo-input-fw.sh.bak-fwcontrol-20261121T225225 /usr/local/sbin/mooo-input-fw.sh
cp -p /usr/local/sbin/lan-emergencia.sh.bak-fwcontrol-20261121T225225 /usr/local/sbin/lan-emergencia.sh
cp -p /etc/unbound/unbound.conf.d/inframais.conf.bak-fwcontrol-20261121T225225 /etc/unbound/unbound.conf.d/inframais.conf && unbound-control reload
rm /etc/fail2ban/jail.d/openvpn-auth-ad.local /etc/fail2ban/filter.d/openvpn-auth-ad.conf && fail2ban-client reload
```

## Fora do escopo (próximos passos)
- TOTP (fase 2). Migração gradual dos ~40 usuários da `infra` e desligamento dela (plano a propor após a validação).
- `aplicar-vpn-ad.sh` **não executado**; fica sem uso nesta abordagem. O cert `InfraMais-ad.alex.cristaldo` pode ser revogado com `mooo-vpn revogar ad.alex.cristaldo`.

## Conta de consulta (svc.vpn.ldap) e helper LDAP — 0.1.15
- A lista de liberados e o nome completo vêm do **`fw-control-ldap-helper`** (socket `/run/fw-control/ldap.sock`), serviço separado:
  root **sem capabilities**, `RestrictAddressFamilies=AF_INET AF_UNIX`, `IPAddressDeny=any`, `IPAddressAllow=172.16.1.254`,
  `ProtectSystem=strict`, escrita só em `/etc/mooo-vpn` e `/etc/fw-control/vpn-ad`. O `snapshot-helper` continua **sem rede**.
- Estados exibidos: OK · NO_CREDENTIAL_FILE · LDAP_AUTH_FAILED (+ data do AD) · LDAP_UNREACHABLE · TLS_ERROR · LDAP_ERROR rc=N.
- **Escopo da tela "Configuração do AD":** servidor, base e grupo valem para o **painel** (lista/teste). O login da VPN continua usando
  os valores do `auth-infra-ad.sh` (não alterado, para não tocar a VPN em produção); a tela avisa se divergirem.

### Trocar a senha da svc.vpn.ldap
1. Na sessão do DC: redefinir a senha da `svc.vpn.ldap` no AD.
2. No painel: VPN → Login com Active Directory → **Configuração do AD** → "Senha da conta de consulta" → digitar a nova → **Testar e gravar**
   (pede senha + MFA). O firewall faz o bind com a senha NOVA; só se passar grava `/etc/mooo-vpn/svc-vpn-ldap.senha` (600 root, atômico,
   sem quebra de linha). Se falhar, a atual é mantida e o motivo aparece (ex.: `LDAP_AUTH_FAILED data 52e`).
3. Cada tentativa errada conta para o bloqueio do AD (10 em 15 min): não repita mais de 2 vezes.
4. Auditoria do produto registra quem/quando/resultado (`vpn.ad.ldap.password`), nunca a senha.
