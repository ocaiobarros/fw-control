# CHG-012 — Revogação de acessos de ex-TIs (17/12/2026)

Pedido do TI (dono). Backups: `/root/revog-heber-matteus-20261217T150828/` (usuarios.json, painel-vpn.json, authorized_keys,
index.txt, CRL, mooo-input-fw.sh) e `/root/infra-pki-index.antes-revog-*`, `/root/infra-crl.antes-revog-*.pem`.

| Item | Ação |
|---|---|
| VPN 1194 (certificados) | revogados via `mooo-vpn revogar`: FelipeSouza, joaofinanceiro, hebersantana, MatteusInfra (CRL regenerada, sem restart) |
| Painel MOOO (https://172.16.0.1) | contas `heber`, `matteus`, `felipe` desativadas (`mooo-painel --desativar`) |
| Painel MOOO `super` | senha resetada (`--senha-stdin`); senha nova só em `/root/senhas-moo-20261217T151135.txt` (600) |
| Painel VPN :9443 `mooo` | senha resetada (`define_senha`); idem arquivo acima |
| SSH | chave `perkal\hebersantana@HEBER-TI` removida de /home/infra/.ssh/authorized_keys |
| Tailscale `heber-ti` 100.81.98.77 | table `ip fwc_bloqueio` (prerouting prio raw, drop saddr @origens); script `/usr/local/sbin/mooo-bloqueios-fw.sh`, chamado no fim de `mooo-input-fw.sh` (boot). kmod_guard: nenhum módulo; lsmod sem diferença |

Desfazer bloqueio: `nft delete table ip fwc_bloqueio` e remover as 2 linhas no fim de `mooo-input-fw.sh`.
Pendências (dono): senhas de root/infra/suporte no host; remoção do heber-ti na malha (admin hrcncomputing, externo);
grupo GG_VPN_Usuarios no AD; perfis baixados pelo Felipe (ex.: Financeiro1).
