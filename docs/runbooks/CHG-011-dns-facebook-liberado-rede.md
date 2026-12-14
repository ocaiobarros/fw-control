# CHG-011 — Facebook liberado no DNS para a rede toda (14/12/2026)

**Pedido:** TI (dono), 14/12/2026 ~14:45 — "libera pro bloco inteiro" (rede toda 172.16.0.0/23), para o login Meta
do WhatsApp Business (connect.trihelix.com.br, máquina 172.16.1.240) funcionar. Substitui a instrução anterior
"não liberar o Facebook inteiro para a rede".

**Causa:** view `restrito` (172.16.1.0/24) tinha `local-zone: "facebook.com." always_nxdomain`;
172.16.1.240 recebeu NXDOMAIN 1.190x para www.facebook.com no dia.

**Mudança:**
- `/etc/unbound/unbound.conf.d/inframais.conf`: linha do facebook comentada (view `restrito` mantida, vazia, para
  bloqueios futuros e para a tela de Exceções de DNS continuar funcionando).
- `excecoes-por-origem.conf` regenerado com `dnsexc.render` (mesmo doc ativo; a view `fwc-helena` deixou de copiar o
  bloqueio). Sem drift no painel. A exceção da Helena agora é redundante (pode ser removida pelo painel).
- `unbound-checkconf` OK → `unbound-control reload_keep_cache`. Sem regra nft para IPs do Facebook no ruleset vivo.

**Backup:** `/root/dns-facebook-liberado-20261214T144642/`

**Reverter:**
```
cp -a /root/dns-facebook-liberado-20261214T144642/* /etc/unbound/unbound.conf.d/
unbound-checkconf && unbound-control reload_keep_cache
```
