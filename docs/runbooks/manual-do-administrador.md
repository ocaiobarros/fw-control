# Manual do administrador

- Instalação (após autorização): `dpkg -i fw-control_<ver>_all.deb` → nada é iniciado; `fw-control-admin bootstrap`;
  `systemctl enable --now fw-control-snapshot-helper.socket fw-control-collector fw-control-history fw-control-api`.
- Portas: API 127.0.0.1:8744 (a própria API serve a UI com `FWC_UI_DIR`; sem nginx).
- Publicação interna: Caddy existente, site `https://fwcontrol.inframais.srv.br` (tls internal, remote_ip LAN/VPN/Tailscale)
  → 127.0.0.1:8744; DNS interno em `/etc/unbound/unbound.conf.d/fwcontrol.conf`. Ver `docs/runbooks/publicacao-caddy.md`.
- Usuários: crie contas nominais; o `admin` bootstrap é break-glass (não removível pela UI). Papéis só concedem níveis inferiores ao seu
  — por isso nenhum SUPER_ADMIN cria outro SUPER_ADMIN pela UI. Admin adicional/reserva: `sudo fw-control-admin create-admin <usuario>`
  (roda como `fw-control`, senha one-time exibida uma vez, troca + TOTP obrigatórios, auditado como `cli:root`).
  Reserva criada em 2026-11-21: `admin-reserva` — guardar credenciais e recovery codes offline, separados do `admin`.
- Four-eyes: `FWC_FOUR_EYES=1` em `/etc/fw-control/fw-control.env`.
- Backup: `fw-control-admin backup /root/fwc-$(date +%F).db` (estado de controle). Restore → gera candidato; nunca aplica.
- Verificações: `fw-control-admin verify-audit`, `fw-control-admin db-check`, `fw-control-admin gates`.
- Desinstalação: `apt purge fw-control` remove somente dados do produto (firewall, rotas, VPN e interfaces intocados).
