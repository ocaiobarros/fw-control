# 05 — VPN (somente leitura; sem chaves copiadas)

## OpenVPN `infra` (openvpn-server@infra, ativo)
| Item | Valor |
|---|---|
| Transporte | udp/1194, `dev tun0`, topology subnet |
| Pool | 192.168.50.0/24 (máx. 80 clientes) |
| Rotas/DNS empurrados | 172.16.0.0/23; DNS 172.16.0.1 |
| Cripto | TLS ≥ 1.2; AES-256-GCM / AES-128-GCM / CHACHA20-POLY1305; tls-crypt (chave **redigida**) |
| PKI | CA `InfraMais-CA-2026` (até 2036-10-02), `/etc/openvpn/infra-pki`; 40 válidos, 1 revogado |
| CRL | `infra-crl.pem`, emitida 2026-10-05, próxima 2036-10-02, `crl-verify` ativo |
| Gerência | 127.0.0.1:7505; status em `/run/openvpn-server/status-infra.log` (2 clientes conectados na coleta) |
| Privilégios | `user nobody`, `group nogroup` |

**Criação:** `novo-usuario-vpn.sh <nome>` → CN `InfraMais-<nome>`, gera `.ovpn` em `/root/vpn-perfis` (700/600).
**Revogação:** `revogar-usuario-vpn.sh <nome>` → revoga no index, regenera CRL, derruba sessão via gerência, apaga o `.ovpn`.
Painel: `mooo-vpn-painel.service` (`mooo-vpn painel`), relatório `vpn-relatorio.py`, config em `/etc/mooo-vpn/`.

## Tailscale
Nó `fw-inframais` 100.109.137.40, NetfilterMode=2, `RouteAll=false`, sem rotas anunciadas; ~27 peers na tailnet.

## Outros
WireGuard (`wg-quick@wg-perkal`) e `openvpn@perkal` **masked**. strongSwan/IPsec, ocserv, SoftEther e L2TP ausentes.
Headscale: só artefatos em `/opt/mooo-cutover/headscale` (não instalado).
