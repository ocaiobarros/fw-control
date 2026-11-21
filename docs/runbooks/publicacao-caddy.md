# Publicação interna via Caddy (CHG-001)

**Autorização:** owner, 2026-11-21 ("pode fazer a opção B pelo Caddy"; nome interno no 443; origem LAN + VPN + Tailscale).
**Por quê:** a API escuta só em 127.0.0.1:8744; o nftables (`table ip mooo_input`, policy drop) só libera 22/53/67/80/443/9443
na LAN, e 443/9443 do 172.16.0.1 já servem os painéis MOOOTECH. Um nome próprio no 443 (SNI/Host) evita qualquer regra nova
no firewall e dá HTTPS (necessário para o cookie `Secure` fora de 127.0.0.1).

## O que mudou (só isto)
1. `/etc/caddy/Caddyfile`: bloco `https://fwcontrol.inframais.srv.br` acrescentado ao final (cópia em `packaging/caddy/fwcontrol.caddy`).
   Backup: `/etc/caddy/Caddyfile.bak-fwcontrol-20261121T190726`. Reload: `systemctl reload caddy` (gracioso, mesmo PID).
2. `/etc/unbound/unbound.conf.d/fwcontrol.conf` (novo; cópia em `packaging/caddy/unbound-fwcontrol.conf`). Aplicado em runtime com
   `unbound-control local_zone/local_data` — **sem reload**, sem limpar cache.

## Controles
- `tls internal` (CA local do Caddy; nenhum pedido ACME/Let's Encrypt para o nome).
- `remote_ip 172.16.0.0/23 192.168.50.0/24 100.64.0.0/10`; fora disso a conexão é abortada (Wi-Fi 172.16.20/30 recusados — testado).
- `header_up X-Real-IP {remote_host}` sobrescreve qualquer valor do cliente; `X-Forwarded-For` removido; a API ignora XFF
  (`--no-proxy-headers`). Testado: X-Real-IP forjado ignorado, auditoria registra o IP real.
- `request_body max_size 2MB`; sem HSTS de propósito (certificado interno: o aviso do navegador precisa continuar contornável).

## Verificação (20261121T190726)
Snapshots PRE-CADDY/POST-CADDY-20261121T190726: único CHANGED = config_manifest (Caddyfile + fwcontrol.conf). nft, rotas, interfaces, tc,
sysctl, listeners, módulos: SAME. Sites existentes (painel 443, painel VPN 9443, portal /guest, redirect 80, drive) com os mesmos
códigos HTTP antes/depois.

## Reverter
```
cp -p /etc/caddy/Caddyfile.bak-fwcontrol-20261121T190726 /etc/caddy/Caddyfile && caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
rm /etc/unbound/unbound.conf.d/fwcontrol.conf && unbound-control local_zone_remove fwcontrol.inframais.srv.br.
```
O acesso por túnel SSH continua funcionando independentemente do Caddy.

## Nota de processo
Durante a preparação foi feita 1 consulta DNS a resolvedor público (`dig @1.1.1.1`) para checar se o nome existia — tráfego de teste
a terceiro, proibido pelas regras. Sem resposta, sem impacto; registrado aqui e não deve se repetir.
