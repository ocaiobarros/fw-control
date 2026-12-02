# CHG-006 — Rotas e dois links (failover) pelo painel

**Autorização:** owner, 2026-12-02: "pode seguir com rotas e os dois links — mas não derruba a minha navegação e nenhum serviço".

## Links
| Link | Interface | Gateway | IP do firewall | Tabela | Papel |
|---|---|---|---|---|---|
| Internet (roteador) | enp3s0 | 192.168.0.1 (DHCP) | 192.168.0.36 | 201 | principal |
| MikroTik Inframais | enp1s0 | 10.255.255.1 | 10.255.255.2 (/30, netplan 60-mikrotik-p30) | 202 | reserva |

## O que o produto põe no kernel (tudo `proto 250` / `protocol 250`)
- Tabelas 201/202 com `default via <gw do link>`; regras 5300–5303: `from <IP do link> lookup main suppress_prefixlength 0` e `from <IP do link> lookup <tabela>`.
  Efeito: só pacotes com ORIGEM no IP de cada link; a rota padrão (DHCP, metric 100) nunca é tocada.
- Failover (quando ligado e acionado): `default via 10.255.255.1 dev enp1s0 metric 10 proto 250` (preferida); retirada na volta.
- Monitor `fw-control-linkmon` (fw-control, só CAP_NET_RAW): gateway + 3 alvos (1.1.1.1, 9.9.9.9, 8.8.8.8) por dentro de cada link, a cada 10 s.
  Failover: principal DOWN 3 rodadas (~30 s) **e** reserva UP 3 rodadas → reserva; principal UP 6 rodadas (~60 s) → volta.
- Ligar o failover na tela exige o reserva saudável nas 3 últimas rodadas.
- Guarda de 1 min reaplica se o networkd remover as rotas/regras do painel.

## Execução em produção (2026-12-02)
- Teste isolado do link 2 (rota só para origem 10.255.255.2, removida em seguida): pacotes SAEM pela enp1s0, NENHUMA resposta volta
  (captura antes de qualquer filtro; contador de rp_filter inalterado) → falta NAT/rota no MikroTik para 10.255.255.0/30.
- 1ª aplicação (15:3x): verificação acusou divergência → **desfeita automaticamente** (bug: `ip -j route show … proto 250` omite o campo
  protocol). Rotas inertes que sobraram nas tabelas 201/202 foram limpas pela guarda após a correção (0.1.41). Teste de regressão adicionado.
- 2ª aplicação 15:37:41, confirmada 15:38:15: 12 casos de encaminhamento comparados (LAN, Wi-Fi, VPN 1194/1195, Tailscale, firewall) — idênticos.
- Medição real: link 1 UP (~21 ms, 0% perda); link 2 gateway OK (0,3 ms) mas SEM internet (100% perda). **Failover desligado e bloqueado.**
- VPN PIDs 1032/1205211 inalterados; inframais-rede não reiniciado.

## Para ativar o link 2 (no MikroTik, fora do firewall)
```
/ip firewall nat add chain=srcnat src-address=10.255.255.0/30 out-interface=<WAN do MikroTik> action=masquerade comment="fw-inframais link2"
```
(e, se houver filtro no forward do MikroTik, aceitar `src-address=10.255.255.0/30`). Depois disso o painel mostra "internet OK" no link 2 em ~30 s
e o botão "Ligar failover" é liberado. Para a LAN sair pelo link 2 durante o failover, o painel precisa também de: Regras do painel →
"Liberar tráfego entre redes" (enp4s0/enp4s0.20/enp4s0.30 → enp1s0) e "Mascarar saída" (oif enp1s0) — sem efeito enquanto não há failover.

## Limitação conhecida
Durante o failover, a VPN que entra pelo link 1 fica indisponível (o OpenVPN responde pela rota padrão; resolver exigiria `multihome` e reinício,
proibido sem janela). A entrada pela VPS (Tailscale) continua funcionando.

## 2026-12-02 (noite) — link 2 liberado e failover LIGADO

- MikroTik hEX (SSH 10.255.255.1:2603; 2602 é Winbox): a causa da falta de internet era o filtro forward
  (só passa `IP's Liberados`, que estava vazia → "DROP GERAL"). O masquerade para a lista WAN já existia.
  Corrigido com uma linha: `/ip firewall address-list add list="IP's Liberados" address=10.255.255.0/30`.
  Backups: no MikroTik `antes-fw-inframais-link2.rsc`; no firewall `/root/mikrotik-hex-export-20261202.rsc`.
- Teste: saída pelo link 2 = 177.105.243.117 (Freeway), 10–21 ms; linkmon wan1 UP, wan2 UP.
- Regras do painel (tx e80440854d4c, confirmada): bloqueios 853 e torrent para enp1s0 (igual ao link 1),
  passagem LAN/VLAN20/VLAN30 → enp1s0, masquerade das três redes pela enp1s0. Sem efeito enquanto o link 1 está no ar.
- Failover ligado (tx 21d081abe86e, confirmada). Rota padrão continua a do DHCP pela enp3s0; decisão do linkmon: "normal".

## 2026-12-02 19:09 — VPN AD (UDP 1195) entrando pelo MikroTik (Freeway 177.105.243.117)

- MikroTik (backup antes: `antes-fw-inframais-vpn1195.rsc` no MikroTik; `/root/mikrotik-hex-export-20261202-antes-vpn1195.rsc`):
  - nat dstnat `in-interface=Link-FREEWAY udp 1195 → 10.255.255.2:1195`
  - nat srcnat `out-interface=ether5 dst 10.255.255.2 udp 1195 → src-nat 10.255.255.1` (a resposta do OpenVPN, que não usa
    multihome, sai pela rota conectada do /30 — sem reiniciar o openvpn-server@infra-ad)
  - filter forward `accept connection-nat-state=dstnat in-interface=Link-FREEWAY` antes do "DROP GERAL"
- Firewall: regra do painel `vpnad1195mkt` (ALLOW_IN enp1s0, origem 10.255.255.1, UDP 1195) — tx 36c54090f4ac, confirmada.
- Teste: cliente OpenVPN de teste (dev null, usuário inexistente) → 177.105.243.117:1195: TLS 1.3 completo,
  "Peer Connection Initiated", AUTH_FAILED esperado. PIDs das VPNs inalterados (1032, 1205211).
- Limitação: o log da VPN mostra 10.255.255.1 como origem desses clientes (não o IP real).
- Pendente: perfil InfraMais-VPN-AD.ovpn precisa de `remote 177.105.243.117 1195` (avisar o agente do DC antes).

## 2026-12-02 19:18 — VPN antiga (UDP 1194) também entra pelo MikroTik

- MikroTik (backup antes: `antes-fw-inframais-vpn1194.rsc`; `/root/mikrotik-hex-export-20261202-antes-vpn1194.rsc`):
  dstnat `Link-FREEWAY udp 1194 → 10.255.255.2:1194` + srcnat `→ 10.255.255.1` pela ether5 (mesmo esquema da 1195;
  o accept forward de dst-nat já existia).
- Firewall: regra do painel `vpn1194mkt` (ALLOW_IN enp1s0, origem 10.255.255.1, UDP 1194) — tx 1b72142cb707, confirmada.
- Teste: cliente sem certificado → 177.105.243.117:1194: servidor (PID 1032, não reiniciado) respondeu e validou o
  certificado do servidor no cliente; recusou por "peer did not return a certificate" (esperado).
- Perfis 1194 (gerados por /usr/local/sbin/mooo-vpn e novo-usuario-vpn.sh) NÃO foram alterados: continuam
  vpn.inframais.srv.br e 157.254.54.10. Acrescentar a Freeway só com horário combinado com o Caio.
