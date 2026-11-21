# 99 — Observações críticas (fatos; nenhuma correção aplicada)

1. **FIREWALL_OWNERSHIP_CONFLICT**: 3 writers ativos (scripts, Tailscale, fail2ban) e 5 dormentes.
2. `nftables.service` está *disabled*, mas `/etc/nftables.conf` executa `flush ruleset`. Um `systemctl start nftables` apaga a produção inteira.
3. A mudança de regra hoje é `delete table` + recriação (não atômica).
4. VISITANTES (VLAN 30) e LAN alcançam 192.168.0.0/24 (rede do modem) pela "WAN".
5. O log de drop na WAN não tem `limit` (146 mil pacotes logados na coleta).
6. Paridade IPv4/IPv6 assimétrica no input (80/443 só em IPv4).
7. SSH aceita senha (`PasswordAuthentication yes`); a exposição está restrita pelo nft (LAN/tun0/tailscale) e pelo fail2ban.
8. O DHCP anuncia 8.8.8.8/1.1.1.1 como DNS, contornado na prática pelo redirect 53.
9. As VLANs e o IP da LAN não estão no Netplan; dependem do oneshot.
10. conntrack: insert_failed=3580 acumulado (29 dias), count 549/65536: folgado.
11. Portas 80/443/9443/8181 ocupadas pelo Caddy: o produto **não** pode usá-las.
