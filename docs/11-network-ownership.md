# 11 — Network ownership (somente leitura)

**Classificação: `MULTIPLE_MANAGERS` → `NETWORK_OWNERSHIP_CONFLICT`** (sem adapter de escrita até decisão do owner).

| Elemento | Dono observado | Evidência |
|---|---|---|
| enp3s0 (WAN, DHCPv4 + SLAAC) | NETPLAN_NETWORKD (`50-cloud-init.yaml`) | `proto dhcp`, `proto ra` |
| enp1s0 (10.255.255.2/30, down) | NETPLAN_NETWORKD (`60-mikrotik-p30.yaml`) | netplan |
| enp4s0 172.16.0.1/23, VLAN 20/30 | CUSTOM (`inframais-rede.service`: lan-emergencia.sh, wifi-vlans.sh) | não estão no netplan |
| tun0 | openvpn-server@infra | `dev tun0` |
| tailscale0, tabela 52, ip rules 5210–5270 | tailscaled | `NetfilterMode=2` |
| rota default | DHCP (systemd-networkd) | `proto dhcp metric 100` |
| failover dual-WAN | `link-watch-inframais.sh` (**dormente**, não agendado) | altera rota default e `ip rule` |

Roteamento dinâmico (FRR): ausente. Adapters futuros (sem escrita genérica de arquivos): `NetplanAdapter` (networkd),
`CustomScriptAdapter` (somente leitura) e `FrrAdapter` (se houver FRR). Sem ownership claro: **no write**.
