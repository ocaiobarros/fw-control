# FIREWALL CONTROL — regras do repositório

> **17/12/2026 — RECONSTRUÇÃO:** o firewall vai ser formatado e reinstalado em Debian 13. Se você está numa máquina
> nova, o prompt vigente é **docs/prompts/REBUILD-DEBIAN13.md** (leia primeiro). O contrato P0 abaixo vale para o
> firewall ANTIGO em produção; no novo, as regras de trabalho estão na seção 9 do prompt de reconstrução.

**READ docs/STATUS.md FIRST.** Prompt vigente: Prompt Mestre v4 (substitui os anteriores).

## P0 — contrato de não-toque da produção
Este host (fw-inframais) É o firewall de produção. Estado: **ADOPTION_NOT_AUTHORIZED** (docs/PRODUCTION-ADOPTION-GATE.md).
No namespace de rede raiz é PROIBIDO alterar/reiniciar: nftables, iptables/ip6tables, ebtables, ipset, ufw, firewalld,
interfaces, VLAN/bridge/bond/VRF, rotas, `ip rule`, netplan/networkd/NM, sysctl, conntrack (`-F`/`-D`), tc/qdisc, XDP,
FRR, VPN (OpenVPN/Tailscale), DHCP, DNS (unbound), Caddy, fail2ban, serviços `mooo-*`/`inframais-*`, reboot.
Nunca: `nft flush ruleset`, `nft -f` no host, `iptables-restore`, `systemctl start|restart nftables`.

## Hard stop (perguntar ao owner antes)
qualquer apt/snap/pip global/npm global · repositório ou chave GPG · build/instalação de binário no sistema ·
criar usuário/grupo · primeiro start de serviço novo · novo listener TCP/UDP · /etc fora de /etc/fw-control ·
**carregar módulo de kernel** (inclui autoload: `nft -c`, criação de veth/dummy/bridge) · qualquer mutação de
firewall/routing/interface · tráfego de teste para terceiros · container runtime (proibido).
Antes de qualquer `nft` em namespace: `fwcontrol.kmod_guard` (ver docs/INCIDENTS.md INC-001).
apt aprovado: `apt-get -s` primeiro; `--no-install-recommends --no-upgrade`; NEEDRESTART_MODE=l; bloquear auto-start.

## Caminhos aprovados
- `/opt/fw-control` (repo, branch `develop`) · config `/etc/fw-control` · state `/var/lib/fw-control`
- logs `/var/log/fw-control` · runtime `/run/fw-control`
- `/root/fw-discovery` (0700; snapshots brutos; nunca no Git)
- network namespaces com prefixo `fwc-lab-` (LAB)
- diretório temporário de testes (pytest tmp_path)

## Testes
- Toda escrita de regra roda **dentro** de `ip netns exec fwc-lab-*`. Os veth são criados com `ip -n <ns>`,
  nunca no namespace raiz. Os testes de LAB exigem root e são marcados `@pytest.mark.lab`.
- Antes/depois de cada fase: `tools/fw-snapshot capture` + `tools/fw-snapshot compare BASELINE NOVO`
  → esperado `NO UNAUTHORIZED CHANGE` (PRODUCTION_MUTATIONS = 0).
- Os testes da API usam TestClient em processo (sem abrir porta).

## Arquitetura (resumo)
Browser → nginx (127.0.0.1) → React/Vite (estático) + FastAPI/Uvicorn (127.0.0.1, usuário sem privilégio)
→ SQLite WAL (control state). `fw-control-collector` (somente leitura) → journal segmentado → history.
`fw-control-snapshot-helper` (único com CAP_NET_ADMIN, só listagens enumeradas, AF_UNIX). `fw-control-broker-write`
NÃO é instalado no firewall real (só pacote de LAB). Carga/benchmark/protection tests: só LAB externo. Sem licenciamento.
Gates granulares: docs/PRODUCTION-ADOPTION-GATE.md. Recursos: docs/09-resource-budget.md (reserva de disco ≥ max(15%, 5 GiB)).
Detalhes: docs/architecture/ARCHITECTURE_CANONICAL_SPEC.md.
