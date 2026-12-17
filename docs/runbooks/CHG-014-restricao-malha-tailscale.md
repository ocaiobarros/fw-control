# CHG-014 — Restrição da malha Tailscale (17/12/2026)

Pedido do TI (dono). A malha é da conta pessoal do ex-TI (hrcncomputing@gmail.com); `mooo_input` aceitava tudo de tailscale0.
Nova table `inet fwc_malha` (input, prioridade -10, antes de mooo_input). De tailscale0 só passam:
- respostas (established/related);
- 100.113.32.81 (vps-inframais-proxy) UDP 1194/1195 — reserva da VPN;
- 100.113.32.81 e 100.101.47.71 (vps-nuvem) TCP 8181 — entrada do drive;
- ping de matriz-fw83 (100.99.42.92) e das VPS.
Resto: log limitado `fwc-malha-drop` + drop. Forward não alterado (o firewall não anuncia rotas na malha; LAN→matriz segue).

Aplicado por `/usr/local/sbin/mooo-bloqueios-fw.sh` (chamado no boot por mooo-input-fw.sh), watchdog 240 s cancelado após
testes: ping matriz/VPS/internet OK, `tailscale ping matriz-fw83` OK, 0 drops em 60 s, kmod_guard OK, sem módulos novos.
Desfazer: `nft delete table inet fwc_malha` (e retirar o bloco do script).
