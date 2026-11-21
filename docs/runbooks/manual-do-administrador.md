# Manual do administrador

- Instalação (após autorização): `dpkg -i fw-control_<ver>_all.deb` → nada é iniciado; `fw-control-admin bootstrap`;
  `systemctl enable --now fw-control-snapshot-helper.socket fw-control-collector fw-control-history fw-control-api`.
- Portas: API 127.0.0.1:8744; UI 127.0.0.1:8743 (nginx loopback, ou a própria API com `FWC_UI_DIR`).
- Usuários: crie contas nominais; o `admin` bootstrap é break-glass (não removível pela UI). Papéis só concedem níveis inferiores ao seu.
- Four-eyes: `FWC_FOUR_EYES=1` em `/etc/fw-control/fw-control.env`.
- Backup: `fw-control-admin backup /root/fwc-$(date +%F).db` (estado de controle). Restore → gera candidato; nunca aplica.
- Verificações: `fw-control-admin verify-audit`, `fw-control-admin db-check`, `fw-control-admin gates`.
- Desinstalação: `apt purge fw-control` remove somente dados do produto (firewall, rotas, VPN e interfaces intocados).
