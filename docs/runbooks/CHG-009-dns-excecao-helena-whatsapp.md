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

## Atualização 2026-12-11 17:40 — gerenciado pelo painel (fw-control 0.1.42)

- Nova tela **Security › Exceções de DNS** (`/dns/excecoes`): lista/cria/edita/remove exceções por máquina; sugere os nomes
  bloqueados recentemente para o IP (log do unbound); mostra o arquivo exato antes de aplicar.
- Aplicação pelo `fw-control-apply-helper` (domínio `dns`): grava SÓ `excecoes-por-origem.conf` (sandbox com escrita só em
  `/etc/unbound/unbound.conf.d`), `unbound-checkconf`, `unbound-control reload_keep_cache`, confere a view carregada;
  falhou → arquivo anterior restaurado. Nasce PENDENTE e volta sozinha em 120 s sem confirmação (barra global).
  Permissões: ver `policy.read`; aplicar `policy.apply` + reautenticação; auditoria `dns.exceptions.apply`.
- Regras: a view da máquina é cópia da view que ela já recebia (+ transparent nos nomes); nomes da lista GERAL (malware)
  são recusados; máquina sem view de bloqueio é recusada.
- A exceção da Helena foi migrada pelo próprio helper (tx 187da9a9dfa4, confirmada): view renomeada de
  `helena-whatsapp` para `fwc-helena`, conteúdo idêntico. Arquivo manual anterior: `/root/excecoes-por-origem.conf.antes-0142`.
- Teste: a Helena consultou `graph.facebook.com` às 17:29 sem bloqueio; 172.16.1.254 segue recebendo NXDOMAIN para *.facebook.com.
- Reverter a versão: `dpkg -i dist/fw-control_0.1.41_all.deb` (o arquivo de DNS fica como está). Reverter a exceção: pela tela,
  ou emergência `rm /etc/unbound/unbound.conf.d/excecoes-por-origem.conf && unbound-control reload_keep_cache`.
