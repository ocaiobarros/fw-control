# 00 — Resumo executivo da descoberta

Host **fw-inframais** (Ubuntu 24.04.5, kernel 6.8.0-147, i5-4590S 4 núcleos, 3,7 GiB RAM) é o gateway da Inframais:
LAN 172.16.0.0/23, Wi-Fi OFICINA (VLAN 20) e VISITANTES (VLAN 30), saída pela enp3s0 (192.168.0.36, rede do modem),
OpenVPN de usuários (udp/1194) e Tailscale para gerência.

- **Dono do firewall:** `MULTIPLE_MANAGERS` → **`FIREWALL_OWNERSHIP_CONFLICT`**: scripts próprios (inframais-rede.service),
  Tailscale (iptables-nft) e fail2ban (nftables dinâmico). Nada foi consolidado. Ver `08-firewall-ownership.md`.
- **Estado:** o host roda o "modo emergência" (`lan-emergencia.sh`), não o ruleset planejado em `/opt/mooo-cutover/`.
- **Mutações de produção durante a descoberta:** 0 (prova por hash canônico, `tools/fw-snapshot compare`).
- **Recursos:** load 0,2; ~2,8 GiB RAM disponível; 213 GB livres. ClickHouse local **não** cabe com folga (ver `09-resource-budget.md`).
- **Riscos críticos:** ver `99-observacoes-criticas.md` (destaque: `nftables.service` com `flush ruleset`).
