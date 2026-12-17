# CHG-013 — Remoção do desvio do e-mail para a matriz (17/12/2026)

Pedido do TI (dono). 7 DNAT manuais (iptables-nft, `ip nat PREROUTING`, sem script de boot) mandavam o acesso da LAN a
`mail.inframais.srv.br` (129.121.42.254: 110,143,465,587,993,995 e 443→20443) para `matriz-fw83` (100.99.42.92) pela malha
Tailscale do ex-TI. Certificado visto via matriz = idêntico ao do servidor real (relay TCP, sem interceptação de TLS).

- Teste prévio: servidor responde direto em todas as portas.
- Removidos com `iptables -t nat -D`; watchdog systemd-run (180 s) cancelado após confirmação; conntrack do destino limpo.
- Verificado: cliente LAN 172.16.1.88 → 129.121.42.254:443 direto (resposta do próprio servidor). Sem módulos novos.
- Mantidos: DNAT 100.99.42.92:443→20443 e masquerade LAN→matriz (tráfego da matriz, não é e-mail).

Backup/rollback: `/root/revog-heber-matteus-20261217T150828/iptables-nat.antes-email.txt` e `restaura-dnat-email.sh`.
