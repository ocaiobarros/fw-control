# EXISTING_FIREWALL_DISCOVERY — fw-inframais

Coleta: 2026-11-21, **somente leitura**. Baseline: `forensics/snapshots/BASELINE-20261121T160313/MANIFEST.json`
(hashes SHA-256 canônicos; os `.raw`/`.canon` ficam fora do Git). Ferramenta: `tools/fwc-snapshot`.

## 1. Host

| Item | Valor |
|---|---|
| Hostname | fw-inframais |
| SO | Ubuntu 24.04.5 LTS (noble) |
| Kernel | 6.8.0-147-generic x86_64 (PREEMPT_DYNAMIC) |
| CPU / RAM | 4 vCPU (i5-4590S) / 3,7 GiB + 3,7 GiB swap |
| NICs | 3× Realtek RTL8111 (enp1s0, enp3s0, enp4s0) |
| Disco | 233 GB LVM, 4% usado |

## 2. Interfaces e endereçamento

| Interface | Tipo | Estado | IPv4 | IPv6 | Papel inferido |
|---|---|---|---|---|---|
| enp3s0 | física | UP | 192.168.0.36/24 (DHCP) | 2804:61dc:d02:de67:…/64 (SLAAC) | **WAN** (link novo, rede privada do modem) |
| enp4s0 | física | UP | 172.16.0.1/23 | link-local | **LAN** corporativa |
| enp4s0.20 | VLAN 20 | UP | 172.16.20.1/24 | link-local | Wi-Fi OFICINA |
| enp4s0.30 | VLAN 30 | UP | 172.16.30.1/24 | link-local | Wi-Fi VISITANTES |
| enp1s0 | física | DOWN | (netplan: 10.255.255.2/30) | — | enlace /30 MikroTik (planejado) |
| tun0 | OpenVPN | UP | 192.168.50.1/24 | link-local | VPN de usuários |
| tailscale0 | Tailscale | UP | 100.109.137.40/32 | fd7a:115c:a1e0::3335:892a | gerência / malha |

Gerência de rede: **systemd-networkd** via Netplan (`50-cloud-init.yaml`, `60-mikrotik-p30.yaml`).
NetworkManager inativo. As VLANs 20/30 e o 172.16.0.1/23 **não** estão no Netplan: são criados em runtime
por `inframais-rede.service` (scripts `lan-emergencia.sh` e `wifi-vlans.sh`).

## 3. Roteamento

- Default IPv4: `via 192.168.0.1 dev enp3s0 proto dhcp metric 100`.
- Default IPv6: via RA (fe80::9a2f:f8ff:fe6e:ef4b), `accept_ra=0` na enp3s0, mas a rota está presente (networkd).
- Policy routing (Tailscale): regras 5210/5230/5250 (fwmark 0x80000/0xff0000) e 5270 → tabela 52 (peers 100.64/10 e fd7a:115c:a1e0::/48).
- VRF: nenhuma. Bridges: nenhuma. Bonds: nenhum.
- `link-watch-inframais.sh` (failover dual-WAN, manipula `ip route`/`ip rule`) existe mas **não está agendado**.

## 4. Netfilter

- `iptables v1.8.10 (nf_tables)`, alternatives → iptables-nft. Tabelas legacy vazias.
- 10 tabelas nft:

| Tabela | Dono | Hooks / política |
|---|---|---|
| ip/ip6 filter, nat, mangle | Tailscale (iptables-nft) | input/forward prio 0 **accept**; ts-* chains; MASQUERADE com mark 0x40000 |
| ip mooo_emerg | inframais-rede (lan-emergencia.sh) | forward prio 0 **policy DROP**; dstnat (DNAT 8080, redirect DNS 53); postrouting masquerade; MSS clamp prio mangle |
| ip mooo_wifi | inframais-rede (wifi-vlans.sh) | forward prio -10; input prio -10; nat prio 90 |
| ip mooo_input | inframais-rede drop-in (mooo-input-fw.sh) | input prio 0 **policy DROP** |
| ip6 mooo_input6 | idem | input prio 0 **policy DROP** |

Semântica relevante: em nftables cada base chain do mesmo hook é avaliada; um `accept` em uma chain **não**
impede o `drop` de outra. O efetivo é: forward IPv4 = interseção de mooo_wifi (-10) ∩ mooo_emerg (0) ∩ ts-forward (0).

### Política efetiva resumida (forward IPv4)

| Origem → Destino | Resultado |
|---|---|
| LAN (enp4s0) → WAN | ACCEPT + masquerade |
| LAN ↔ tailscale0 | ACCEPT |
| LAN → LAN (hairpin) | ACCEPT |
| VLAN20 → WAN, LAN | ACCEPT |
| VLAN30 → WAN | ACCEPT (só internet) |
| tun0 → LAN, VLAN20 | ACCEPT |
| qualquer → WAN tcp/853 (DoT) | DROP |
| qualquer → WAN torrent 6881-6999, 51413 | DROP (contado) |
| demais | DROP (política) |

NAT: DNAT `172.16.0.1:8080 → 172.16.0.18:8080` (UniFi) com hairpin masquerade; redirect DNS 53 → unbound local;
masquerade 172.16.0.0/23 e VLANs 20/30 na enp3s0. **IPv6: forwarding=0** (sem roteamento IPv6).

### Input (o próprio firewall)

IPv4 policy DROP. Permite: lo, established/related, tailscale0, ICMP echo/unreach/time-exceeded, WAN udp/1194 (OpenVPN),
WAN tcp/80,443 (Caddy), DNS/DHCP das LANs, 80/443/9443 de LAN/VLAN20/tun0, SSH de LAN/tun0, 8099 de tun0.
Drop logado na WAN **sem rate-limit** (146k pacotes no momento da coleta).
IPv6 policy DROP; permite todo ICMPv6, link-local, tailscale0, DHCPv6 client (546).

## 5. Serviços relevantes

| Serviço | Estado | Observação |
|---|---|---|
| inframais-rede.service | enabled/active | **dono principal do firewall** |
| tailscaled | enabled/active | NetfilterMode=2 (gerencia iptables-nft) |
| fail2ban | active | jail sshd, `banaction = nftables` (cria tabela própria ao banir) |
| openvpn-server@infra | active | udp/1194, tun0 |
| caddy | active | :80, :443, :9443, :8181 (proxy dos painéis) |
| unbound | active | DNS 53 nas LANs (filtro/relatório) |
| dhcpd (processo avulso) | ativo | iniciado pelos scripts; isc-dhcp-server.service **masked** |
| mooo-painel / mooo-portal / mooo-vpn-painel | active | painéis Python 127.0.0.1:8096-8099; leem conntrack, **não** escrevem nft |
| nftables.service | disabled | `/etc/nftables.conf` começa com `flush ruleset` — **perigoso** |
| ufw.service | enabled, `ENABLED=no` | inativo |
| firewalld, FRR, Suricata, Snort, CrowdSec, Docker, Podman, K8s, strongSwan | ausentes | |

## 6. Conntrack, TC, eBPF, sysctl

- conntrack 549/65536 (buckets 65536). Estatísticas acumuladas: invalid=325016, insert_failed=drop=3580, clash_resolve=698680.
- TC: apenas `fq_codel`/`noqueue` padrão; sem classes ou filtros. Existe `qos-inframais-cake.sh` em /opt (não aplicado).
- eBPF: somente programas cgroup do systemd. Nenhum XDP/tc-BPF.
- sysctl: ip_forward=1, ipv6 forwarding=0, rp_filter=2 (loose) em all/default/WAN/LAN, syncookies=1, redirects off.

## 7. Artefatos de planejamento existentes (não aplicados)

`/opt/mooo-cutover/` contém um ruleset alvo (`inframais-fw.nft`), scripts de cutover/rollback e QoS CAKE.
O host roda hoje o **"modo emergência"** (scripts `lan-emergencia.sh`), não o ruleset do cutover.
`atualiza-ip-publico.sh` referencia `ip mooo_nat`, tabela que **não existe** no runtime.

## 8. Achados (sem ação: modo read-only)

| ID | Severidade | Achado |
|---|---|---|
| F-01 | Alta | Múltiplos gerenciadores no mesmo hook (ver FIREWALL_OWNERSHIP.md). |
| F-02 | Alta | `systemctl start/restart nftables` executaria `flush ruleset` e apagaria **todas** as tabelas de produção. |
| F-03 | Média | Visitantes (VLAN30) e LAN alcançam 192.168.0.0/24 (rede do modem atrás da WAN); isolamento de convidados incompleto. |
| F-04 | Média | Log de drop na WAN sem `limit` (risco de inundar o journal). |
| F-05 | Média | Paridade IPv4/IPv6: Caddy 80/443 aceito na WAN IPv4, bloqueado em IPv6 (pode ser intencional). |
| F-06 | Baixa | `ct state invalid drop` existe no input, mas não no forward da mooo_emerg (invalid cai na política drop, sem contador). |
| F-07 | Baixa | conntrack `insert_failed=3580`: monitorar (clash em UDP/DNS é comum). |
| F-08 | Info | Estado de rede (VLANs, IP da LAN) não persiste via Netplan; depende do oneshot. |
| F-09 | Info | Scripts usam `nft delete table` + recriação (não atômico); janela curta sem filtro durante restart do serviço. |
