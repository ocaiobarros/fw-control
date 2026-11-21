# FIREWALL CONTROL — regras do repositório

## P0 — contrato de não-toque da produção
Este host (fw-inframais) É o firewall de produção. Estado: **ADOPTION_NOT_AUTHORIZED** (docs/PRODUCTION-ADOPTION-GATE.md).
No namespace de rede raiz é PROIBIDO alterar/reiniciar: nftables, iptables/ip6tables, ebtables, ipset, ufw, firewalld,
interfaces, VLAN/bridge/bond/VRF, rotas, `ip rule`, netplan/networkd/NM, sysctl, conntrack (`-F`/`-D`), tc/qdisc, XDP,
FRR, VPN (OpenVPN/Tailscale), DHCP, DNS (unbound), Caddy, fail2ban, serviços `mooo-*`/`inframais-*`, reboot.
Nunca: `nft flush ruleset`, `nft -f` no host, `iptables-restore`, `systemctl start|restart nftables`.

## Hard stop (perguntar ao owner antes)
Instalar/alterar pacotes que afetem componentes existentes · iniciar serviço que escute rede no host ·
criar usuários/grupos de sistema · escrever em /etc fora de área aprovada · qualquer 1ª mutação real.
Ao instalar pacote de dev: `NEEDRESTART_MODE=l apt-get install --no-install-recommends ...`.

## Caminhos aprovados
- `/opt/fw-control` (repo, branch `develop`)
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
`fw-control-broker` (root, AF_UNIX `/run/fw-control/broker.sock`, operações tipadas). Em produção, só operações de
leitura; operações de escrita aceitam **apenas** alvos LAB `fwc-lab-*`. Sem licenciamento.
Detalhes: docs/architecture/ARCHITECTURE_CANONICAL_SPEC.md.
