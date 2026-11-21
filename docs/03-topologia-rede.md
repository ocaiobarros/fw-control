# 03 — Topologia de rede

```
                    Internet
                       │
                 modem 192.168.0.1  (DNS 192.168.0.1; IPv6 RA fe80::9a2f:f8ff:fe6e:ef4b)
                       │ 192.168.0.0/24 (rede privada do modem; 2804:61dc:d02:de67::/64)
                 enp3s0 192.168.0.36 (DHCP) ── WAN, 1 Gb/s full
 ┌──────────────── fw-inframais ───────────────────────────────┐
 │ tailscale0 100.109.137.40  (tabela 52, fwmark 0x80000)        │
 │ tun0 192.168.50.1/24       (OpenVPN usuários)                 │
 │ enp1s0 DOWN  (netplan 10.255.255.2/30 → MikroTik, futuro)     │
 └──────── enp4s0 172.16.0.1/23 ── LAN, 1 Gb/s full ──────────────┘
            ├─ enp4s0.20 172.16.20.1/24  Wi-Fi OFICINA
            └─ enp4s0.30 172.16.30.1/24  Wi-Fi VISITANTES
```

- MTU 1500 em todas as físicas; driver r8169; TSO/GSO desligados, GRO e checksums ligados.
- Vizinhos (ARP/ND): enp4s0 15 REACHABLE, 17 STALE, 28 FAILED; enp3s0 2 REACHABLE.
- Forwarding: IPv4 = 1, IPv6 = 0. rp_filter = 2 (loose). syncookies = 1. Redirects desligados.
- Resolvers do host: 192.168.0.1 (enp3s0), 100.100.100.100 (Tailscale). Clientes usam o Unbound local.
- softnet: sem drops; squeezed ≤ 9.
- Policy routing e rotas: ver `04-firewall-nat.md §3`.
