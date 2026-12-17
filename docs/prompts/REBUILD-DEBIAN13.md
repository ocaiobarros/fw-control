# PROMPT — Reconstrução do firewall Infra+ do zero (Debian 13 + FIREWALL CONTROL)

> Prompt de handoff escrito em 17/12/2026 pela sessão do Claude Code que operou o firewall antigo (Ubuntu 24.04,
> `fw-inframais`). O dono (TI da Infra+) vai formatar a máquina, instalar **Debian 13 (trixie)** e abrir um Claude Code
> novo para desenvolver tudo **do zero**. Fale sempre em **português do Brasil** com o dono.

## 1. Objetivo

Firewall novo, **declarativo**, instalado e operado pelo **FIREWALL CONTROL** (este repositório) — sem nada herdado da
MOOOTECH/ex-TIs:

- **SEM Tailscale** (a malha era a conta pessoal do ex-TI `hrcncomputing@gmail.com`).
- **SEM painéis `mooo-*`** (mooo-painel, mooo-vpn, mooo-portal, relatorio-acessos-web) — tudo vira tela do FIREWALL CONTROL.
- **SEM a VPN antiga** (OpenVPN 1194 com CA própria de 04/10/2026 — pode ter sido copiada por ex-TIs). CA **nova**.
- **Só o dono tem acesso administrativo.** Ninguém mais, inclusive contas compartilhadas (`suporte`, `infra`).
- Reinstalar/trocar hardware = instalar o .deb + aplicar o arquivo de configuração do site (versionado no Git).
- Não perder dados (seção 6) e minimizar a parada dos usuários (seção 8).

## 2. Hardware e links (medido no firewall antigo)

- Intel i5-4590S, **3,7 GB RAM**, SSD 238 GB (`sda`). Orçamento de RAM apertado: nada de serviços pesados.
- NICs (nomes no Ubuntu; conferir no Debian 13 pelos MACs):
  - `b4:b0:24:ca:41:e2` (enp3s0) → **modem** 192.168.0.1, firewall 192.168.0.36/24 (DHCP). IP público **206.0.27.210**
    (NAT do modem). Também IPv6 por RA (2804:61dc:d02:de67::/64).
  - `b4:b0:24:ca:3a:20` (enp1s0) → **MikroTik** 10.255.255.1, firewall 10.255.255.2/30. Link **Freeway**, IP público
    **fixo 177.105.243.117** (o /30 público fica no MikroTik).
  - `10:98:36:fe:8d:23` (enp4s0) → **LAN** 172.16.0.1/23 (sem tag), VLAN 20 = 172.16.20.1/24 (Wi-Fi OFICINA),
    VLAN 30 = 172.16.30.1/24 (Wi-Fi VISITANTES).
- Hoje: internet principal pelo modem; Freeway como segundo link (policy routing "responde pelo mesmo link": tables
  201/202). O dono quer failover entre os dois.

## 3. Serviços que o firewall novo precisa entregar

| Serviço | Requisito |
|---|---|
| Roteamento/NAT | LAN e VLANs → internet; dual-WAN com failover (modem ⇄ Freeway) e "resposta pelo mesmo link" |
| Firewall | política drop por padrão no input; nada administrativo exposto à WAN |
| DHCP | LAN 172.16.0.100–172.16.1.199 (DNS 172.16.1.254 e 172.16.0.1, gw 172.16.0.1); VLAN 20 .20–.250; VLAN 30; **77 reservas** (migrar) |
| DNS (unbound) | forward 1.1.1.1/8.8.8.8/9.9.9.9; zona `ad.grupoinframais.com.br` → DC 172.16.1.254; `unifi.` → 172.16.0.18; `drive.inframais.srv.br` e o painel resolvendo para o firewall na LAN; blocklist de malware (~212 mil entradas; hoje SEM atualização agendada — ver 3.1); bloqueio/liberação manual; **views por origem** (o Facebook foi LIBERADO para a rede toda em 14/12, CHG-011); exceções por origem (tela já existe) ; `serve-expired` ligado (CHG-010); log de consultas por IP (relatórios) |
| VPN de usuários | **OpenVPN, login do AD + certificado por pessoa** (CA nova, emitida pelo painel). LDAP: `ldaps://dc01-inframais.ad.grupoinframais.com.br:636`, grupo `CN=GG_VPN_Usuarios,OU=Grupos,DC=ad,DC=grupoinframais,DC=com,DC=br`, conta de bind `svc.vpn.ldap` (**não alterar essa conta no AD**; a senha é pedida ao dono, nunca vai para log/argv/env/banco/API). Pool 192.168.51.0/24, push rota 172.16.0.0/23, DNS 172.16.0.1, domínio do AD, block-outside-dns. Entrada pelo **IP fixo 177.105.243.117** (MikroTik encaminha UDP 1195); reserva pelo modem 206.0.27.210 |
| VPN de administração | **WireGuard só do dono**, porta UDP alta, no IP fixo. SSH e painel só por ela + LAN |
| Túnel com a matriz | **WireGuard site-a-site** (substitui o Tailscale). Matriz hoje = `matriz-fw83`, IP público 45.182.17.45 — confirmar com o dono quem administra |
| Drive de fora | publicar `drive.inframais.srv.br` (ownCloud em **172.16.1.250:80**, servidor interno — o firewall não guarda os arquivos) direto pelo firewall com TLS válido; **sem VPS no meio** |
| Painel | FIREWALL CONTROL (FastAPI + React) atrás de Caddy, `fwcontrol.inframais.srv.br`, só LAN/VPN-admin; usuário do dono com 2FA + conta de emergência offline |
| Portal do Wi-Fi (LGPD) | portal de aceite para VISITANTES/OFICINA (UniFi aponta para `http://172.16.0.1/guest/`); **migrar os aceites** (portal.db, tabela `aceites`) |
| Relatórios de acesso | por máquina/usuário a partir do log de DNS (substitui o relatorio-acessos) |
| Auditoria e alerta | log de quem fez o quê (já existe no FWC) + **vigia de acesso administrativo** com alerta (SSH, sudo, login no painel, VPN) |
| QoS | hoje só fq_codel no WAN |

### 3.1 Como a rede roda hoje (reproduzir igual, só tirando os ex-TIs do circuito)

Levantado do ruleset vivo em 17/12/2026 (cópia completa em `estado/nft-ruleset.txt` do pacote de referência):

- **Forward (policy drop):** established/related aceito; invalid drop; LAN (`enp4s0`) → WAN e LAN↔LAN livre;
  OFICINA (VLAN 20) → WAN **e** LAN; VISITANTES (VLAN 30) → **só WAN** (isolada); nada entra nas VLANs 20/30 vindo de
  outras redes; VPN usuários (tun0 antiga, tun1 AD) → LAN e OFICINA.
- **Bloqueios de saída:** DNS-over-TLS (TCP 853) para a WAN; torrent (6881-6999, 51413).
- **DNS forçado:** todo tráfego porta 53 de LAN/VLANs é **redirecionado** para o unbound local (ninguém usa DNS externo).
- **NAT:** masquerade de LAN e VLANs nos **dois** links (modem e MikroTik/Freeway). MSS clamp no forward.
- **Port-forward interno:** `172.16.0.1:8080` → **controlador UniFi 172.16.0.18:8080** (inform dos APs) com masquerade
  de volta. Sem isso os APs perdem o controlador.
- **DHCP:** LAN 172.16.0.100–172.16.1.199 (domain `localdomain`, DNS 172.16.1.254 + 172.16.0.1); OFICINA
  172.16.20.20–.250 (DNS 172.16.20.1); VISITANTES 172.16.30.20–.250 (DNS 172.16.30.1, lease 30–60 min); 77 reservas.
- **Input:** SSH só LAN (e VPN, a corrigir: no novo só LAN + WireGuard admin); DNS/DHCP nas redes internas; portal e
  painel 80/443 na LAN/VLAN 20; log limitado de drop na WAN.
- **fail2ban:** jails `sshd` (5 tentativas, 1 h) e `openvpn-auth-ad`.
- **QoS:** só `fq_codel` em todas as interfaces.
- **IPv6:** só na WAN do modem (SLAAC); LAN sem IPv6 e sem forwarding v6. Manter assim salvo decisão do dono.
- **Relatórios:** `relatorio-acessos.py` a cada 15 min + diário (cron), a partir do log de consultas do unbound.
- **Blocklist de malware:** o script `atualiza-blocklist-inframais.sh` **não está agendado** — a lista é de
  27/10/2026. No novo: agendar atualização diária de verdade.
- **Monitoração FARMTECH:** serviços `farmtech-conns`/`farmtech-dns` (MOOOTECH) capturam conexões e DNS da máquina
  172.16.0.219. **Perguntar ao dono** se continua (dados em `/var/log/farmtech`, no pacote complementar).
- NTP: systemd-timesyncd.

Não migrar: DNAT de e-mail para a matriz (removido, CHG-013), regras `129.121.42.254` (servidor de e-mail cPanel que
está sendo desligado — e-mail vai para o M365), DNAT 129.121.42.254→matriz, Tailscale, VPS relay (157.254.54.10),
`mooo-*`, `inframais-rede.service`, contas `infra`/`suporte`, sudo do suporte.

## 4. Segurança (requisito do dono: "ninguém além de mim")

- SSH: só chave, sem senha, sem root login; só LAN + WireGuard admin. Nunca pela WAN nem pela VPN de usuários.
- Nenhuma conta compartilhada. Painel: 1 admin (dono) com TOTP + break-glass offline. Sem contas QA esquecidas.
- Nada de terceiros com acesso (Tailscale, VPS, chaves antigas). CA da VPN nova; nada copiado do disco antigo
  além de **dados** (seção 6).
- Segredos: arquivos 0600 root, lidos por SSH_ASKPASS/stdin; nunca em log, argv, env persistente, banco, API, journal,
  snapshot ou Git.
- Logs de auditoria com cópia fora do firewall.
- Ex-TIs com acesso revogado (contexto): Heber Santana, Matteus, Felipe Souza; também João (financeiro).
  Pendências externas do dono: posse da **Cloudflare** (DNS de inframais.srv.br — crítico), Wix, cPanel, VPS,
  MikroTik (`caio@mKT` e demais), modem, UniFi.

## 5. Arquitetura desejada do produto ("linguagem de deploy do FWC")

- Um **arquivo de configuração do site** (YAML/TOML versionado no Git, sem segredos) descreve: interfaces por MAC,
  links/WAN e failover, redes/VLANs, DHCP + reservas, DNS (forwarders, zonas, bloqueios, exceções), regras de
  firewall/NAT/port-forward, VPNs (usuários, admin, site-a-site), publicações (Caddy), usuários do painel.
- O FWC **renderiza** nft, unbound, kea-dhcp ou isc-dhcp, openvpn, wireguard, caddy, systemd-networkd e **aplica** com
  o modelo que já existe no apply-helper: validação (`nft -c`, `unbound-checkconf`…), aplicação atômica, estado
  PENDING com rollback automático (timer), confirmação pela barra global, auditoria.
- Instalador: `.deb` para **Debian 13** (Python 3.13, nodejs do Debian; revisar dependências do pacote atual, que foi
  feito para Ubuntu 24.04/Python 3.12/Node 18) + `fwctl bootstrap site.yaml` para a primeira aplicação.
- Telas novas: portal LGPD, relatórios de acesso, bloqueios de DNS, VPN de usuários (emitir/revogar/baixar perfil com
  CA nova), WireGuard admin/site, DHCP e reservas, links/failover, vigia/alertas.

## 6. Dados a preservar (estão no pacote de referência — NÃO no Git)

Pacote gerado no firewall antigo: `/root/fw-referencia-20261217T172030.tar.gz` (sem senha; contém chaves antigas —
**copiar para mídia externa ANTES de formatar** e guardar com o dono). Dentro: `config.tar.gz` (etc/var) + `estado/`.

Pacote complementar: `/root/fw-dados-complementar-20261217T183830.tar.gz` — auditoria e índice do painel antigo
(`/var/lib/mooo-painel`), relatórios (`/var/lib/mooo-acessos`), **logs de DNS por IP** (`consultas.log*`, ~30 dias),
capturas FARMTECH, fail2ban, sudo-io do `suporte`, e a pasta `forense/` (journal completo das VPNs, sessões por
usuário, histórico João/Felipe, DNS da sessão do João 16→17/12, journal SSH/sudo). Também guardar fora.

Migrar: reservas DHCP (`/etc/dhcp/dhcpd.conf.emerg-wifi`), listas manuais de bloqueio/liberação
(`/etc/unbound/inframais-*-manual.txt`), exceções de DNS (`excecoes-por-origem.conf` / `dns_active.json`), aceites do
portal (`/var/lib/mooo-portal/portal.db`, `nomes.json`), nomes de máquinas, auditoria do painel antigo
(`/var/lib/mooo-painel/auditoria.db`) e do FWC (`/var/lib/fw-control/control.db`, append-only com hash chain) para
arquivo, log de ações da VPN (`/var/lib/mooo-vpn/acoes.log`), relatórios (`/var/lib/mooo-acessos`).
Lista de usuários de VPN ativos (45 na VPN antiga + 5 no grupo do AD) = base para emitir perfis novos de quem
continua (o dono decide quem continua).

## 7. Histórico relevante (runbooks em docs/runbooks)

CHG-009 exceções de DNS por origem · CHG-010 serve-expired · CHG-011 Facebook liberado para a rede · CHG-012 revogação
de ex-TIs · CHG-013 remoção do desvio do e-mail · CHG-014 restrição da malha Tailscale. Incidente INC-001: `nft -c`
autocarrega módulos de kernel (usar `fwcontrol.kmod_guard`). Nunca `pkill -f`/`pgrep -f` dentro de comandos do
Bash tool (casa com o próprio shell).

## 8. Plano de troca combinado com o dono

1. Desenvolver e testar em **Debian 13 de laboratório** (VM) antes de formatar.
2. Antes de formatar: **imagem completa do disco** (Clonezilla em HD externo) + pacote de referência fora da máquina.
3. Noite da troca: LAN temporariamente no **MikroTik** (DHCP + internet sem filtro) → instalar Debian 13 → .deb +
   `site.yaml` → testes (internet, DHCP, DNS, VLANs/Wi-Fi, VPN, drive, matriz, e-mail M365) → LAN de volta.
4. Perfis de VPN novos entregues aos usuários **antes** da troca. Se falhar: restaurar a imagem.

## 9. Regras de trabalho

- Produção é sagrada: "não derrubar o firewall nem a navegação". Mudança em produção só com ok explícito do dono,
  com rollback automático e teste depois.
- Pacotes novos, módulos de kernel, integrações externas e serviços novos: pedir aprovação.
- Nunca inventar dados. Commits com runbook; push no GitHub `ocaiobarros/fw-control` (branch `develop`).
