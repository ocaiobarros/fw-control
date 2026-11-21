# 10 — Arqueologia (somente leitura; segredos redigidos)

Fontes lidas no lugar: `/root/.bash_history`, `/home/{infra,suporte}/.bash_history`, `/var/log/apt/history.log`,
`/var/log/auth.log*` (linhas `sudo COMMAND=`), `last -x`, `journalctl --list-boots`, cron, timers.
Nenhum histórico bruto foi copiado para o repositório.

## Como o firewall foi criado
1. 2026-09/10: o pacote `pacote-cutover` foi copiado de uma estação Windows (`scp ... infra@192.168.1.63:/tmp/`)
   para `/opt/mooo-cutover`; depois foram rodados `cutover-inframais.sh base` e `preparar`. O `preparar` reprovou o unbound
   (faltava `root.key`) e os passos de OpenVPN ficaram com "chaves ainda não copiadas".
2. O cutover completo **não** foi executado. A operação ficou no "modo emergência": `lan-emergencia.sh` + `wifi-vlans.sh`,
   persistidos por `inframais-rede.service`.
3. 2026-10-27: `mooo-input-fw.sh` foi criado (filtro de INPUT, incluindo o bloqueio de SSH no IPv6 da WAN), com drop-in no serviço.
4. 2026-10-28: checagem pós-mudança ("CONEXAO-NOVA-OK") e backup tar de `/etc/nftables.conf`, unbound, dhcp, openvpn, caddy,
   painéis e scripts (o arquivo saiu via stdout; não há cópia local).
5. 2026-11-18: análise do enlace enp1s0/MikroTik; `mkt-borda.sh` arquivado em `/root/mkt-borda.sh.obsoleto-enp3s0`.
6. 2026-11-21 15:33–15:36 (antes desta sessão): `apt-get upgrade` (inclui tailscale 1.104.5→1.104.7, systemd, iproute2,
   netplan) e `apt dist-upgrade` (kernel 6.8.0-151 instalado; **host ainda roda 6.8.0-147: reboot pendente**), `autoremove`.

## Persistência das regras
Somente via `inframais-rede.service` (oneshot); não há `nftables.service`/netfilter-persistent em uso.
Tailscale recria as próprias chains ao iniciar.

## VPN (procedimentos)
`novo-usuario-vpn.sh` / `revogar-usuario-vpn.sh` (ver 05-vpn.md). Os painéis `mooo-painel`/`mooo-vpn` têm usuários próprios
(`/etc/mooo-painel/usuarios.json`, criação via `mooo-painel --usuario X --perfil admin --senha-stdin`).

## Observabilidade já existente
- `farmtech-conns.service`: `conntrack -E -e NEW` filtrando **um host específico** (172.16.0.219) → `/var/log/farmtech/conns.log`.
- `farmtech-dns.service`, `relatorio-acessos.py` (cron 15 min), log de consultas do unbound.
- Auditoria do host: auditd, `sudo-io` para o usuário `suporte`, `auditoria.db` do mooo-painel.
