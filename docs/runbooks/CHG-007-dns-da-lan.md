# CHG-007 — DNS da LAN sem resolvedores públicos (2026-12-03)

Antes: DHCP da LAN entregava `172.16.1.254, 8.8.8.8, 1.1.1.1` — quando o Windows caía para a reserva pública,
nomes do AD (ad.grupoinframais.com.br) falhavam (logon/GPO/cloud intermitentes).
Agora: `172.16.1.254, 172.16.0.1` (DC primeiro; o unbound do firewall encaminha ad.grupoinframais.com.br para o DC e
responde igual — testado: cloud.ad, _ldap._tcp SRV, google, drive).

Atenção: hosts de 172.16.1.0/24 que caírem no unbound recebem a view "restrito" (facebook.com bloqueado) — política já existente.

Arquivos (backup `*.bak-dnslan-20261203T171337`):
- /etc/dhcp/dhcpd.conf.emerg e .emerg-wifi (em uso)
- /opt/mooo-cutover/dhcpd.conf — ORIGEM que o lan-emergencia.sh usa no boot. Estava desatualizada: no reboot
  traria de volta a reserva .181 do ownCloud, DNS só 172.16.0.1 e range até .200. Agora = dhcpd.conf.emerg
  (o sed do script vira no-op; conferido com diff).
- /etc/inframais-staging/dhcpd.conf (staging, só as linhas de DNS)

dhcpd reiniciado (unidade transitória dhcpd-emerg-20261203T171353): ~3 s sem DHCP, 270 concessões preservadas.
Clientes pegam o DNS novo na renovação (lease 600 s).
