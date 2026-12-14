# CHG-010 — DNS: respostas do cache mesmo com TTL vencido (serve-expired) — 2026-12-14

Pedido do owner: "pode aplicar o ajuste no DNS". Diagnóstico antes: link ~300/258 Mbit/s, uso médio 10–30 Mbit/s,
latência estável, sem perdas, DNS mediana ~40 ms — a lentidão relatada não está no firewall; ajuste é ganho marginal.

- Arquivo novo: `/etc/unbound/unbound.conf.d/desempenho.conf` (serve-expired yes, ttl 3600, client-timeout 0).
- Aplicado com `unbound-checkconf` + `unbound-control reload_keep_cache` (cache mantido, sem reiniciar).
- Conferido: DNS resolvendo, exceção da Helena (fwc-helena) carregada, painel sem divergência.
- Reverter: `rm /etc/unbound/unbound.conf.d/desempenho.conf && unbound-control reload_keep_cache`.
