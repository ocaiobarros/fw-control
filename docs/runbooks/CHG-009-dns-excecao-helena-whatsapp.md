# CHG-009 — Exceção de DNS por origem: Helena (WhatsApp Cloud API) — 2026-12-11

Pedido: Helena (CSA-Infra+, VM 675, 172.16.1.204) recebia NXDOMAIN para graph.facebook.com (view "restrito" bloqueia
facebook.com para 172.16.1.0/24). Liberado SÓ para 172.16.1.204 e SÓ graph.facebook.com + star.c10r.facebook.com.

- Arquivo NOVO: `/etc/unbound/unbound.conf.d/excecoes-por-origem.conf` (view `helena-whatsapp` com `view-first`,
  `facebook.com` always_nxdomain + os dois nomes `transparent`; `access-control: 172.16.1.204/32 allow` explícito).
- Nenhum arquivo existente alterado (backup desnecessário); view "restrito" intacta.
- Aplicado: `unbound-checkconf` OK → `unbound-control reload_keep_cache` (cache mantido).
- Verificado: `view_list_local_zones` das duas views; após o reload 172.16.1.254 e 172.16.1.149 continuam recebendo
  always_nxdomain para *.facebook.com; .204 sem nenhum bloqueio registrado.
- Reverter: `rm /etc/unbound/unbound.conf.d/excecoes-por-origem.conf && unbound-control reload_keep_cache`.
