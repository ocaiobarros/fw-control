# 06 — Serviços

| Serviço | Escuta | Função |
|---|---|---|
| unbound | 127.0.0.1, 172.16.0.1, .20.1, .30.1 :53 | DNS recursivo/forward (9.9.9.9, 8.8.8.8, 1.1.1.1) + blocklist + local-zones |
| systemd-resolved | 127.0.0.53/54 | resolver do host |
| dhcpd (processo avulso) | udp/67 | escopos 172.16.0.100–172.16.1.199, .20.20–250, .30.20–250; 79 reservas; isc-dhcp-server.service **masked** |
| caddy | :80, :443, :9443, :8181 | proxy para painéis 127.0.0.1:8096/8097/8098 e para 172.16.1.250 (drive.inframais.srv.br; ownCloud, IP fixo desde 2026-12-02 — antes 172.16.0.181) |
| mooo-painel / mooo-portal / mooo-vpn-painel | 127.0.0.1:8096–8098, 0.0.0.0:8099 | painéis Python (leem conntrack; não escrevem nft) |
| relatorio-acessos-web | — | relatório de acessos (User=nobody) |
| farmtech-conns / farmtech-dns | — | scripts de monitoramento |
| sshd | :22 | gerência |
| openvpn-server@infra | udp/1194, 127.0.0.1:7505 | VPN |
| tailscaled | udp/41641 | malha |
| fail2ban | — | jail sshd (nftables) |
| rsyslog, auditd, cron, timesyncd | — | base |

Observação de DHCP: os escopos anunciam DNS `172.16.1.254, 8.8.8.8, 1.1.1.1`, mas o `redirect :53` da mooo_emerg força o Unbound local.
IDS/IPS (Suricata/Snort/CrowdSec), proxy (Squid), SNMP, Zabbix e Prometheus: **ausentes**.
