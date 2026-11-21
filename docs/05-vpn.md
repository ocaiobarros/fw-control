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

**Procedimento real (verificado no código, 2026-11-21):** `/usr/local/sbin/mooo-vpn` (Python + easy-rsa 3, PKI `/etc/openvpn/infra-pki`,
EC prime256v1, validade de 3650 dias). `criar` → `build-client-full <CN> nopass` + perfil em `/var/lib/mooo-vpn/perfis/<CN>.ovpn` (0600);
`revogar` → `revoke` + `gen-crl` + publicação atômica em `/etc/openvpn/server/infra-crl.pem` + `kill <CN>` na gerência 7505 + remoção do perfil.
O painel `mooo-vpn-painel.service` expõe as mesmas ações. Log: `/var/lib/mooo-vpn/acoes.log`.

**Correção desta documentação:** a versão anterior descrevia `novo-usuario-vpn.sh`/`revogar-usuario-vpn.sh` como procedimento,
inferindo pelos cabeçalhos. Verificado: esses scripts apontam para `/etc/openvpn/openvpn-ca` (easy-rsa 2, `tls-auth`,
`AES-256-CBC`, `comp-lzo`), diretório que **não existe** neste host. São legado inoperante (falham no `cd`).
Risco operacional: alguém usar o script antigo e achar que revogou um acesso. Ver 99-observacoes-criticas.md §12.

## Tailscale
Nó `fw-inframais` 100.109.137.40, NetfilterMode=2, `RouteAll=false`, sem rotas anunciadas; ~27 peers na tailnet.

## Outros
WireGuard (`wg-quick@wg-perkal`) e `openvpn@perkal` **masked**. strongSwan/IPsec, ocserv, SoftEther e L2TP ausentes.
Headscale: só artefatos em `/opt/mooo-cutover/headscale` (não instalado).
