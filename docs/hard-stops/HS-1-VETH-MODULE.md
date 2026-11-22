# HS-1 — Carregar o módulo `veth` (LAB local) — PEDIDO DE APROVAÇÃO (não executado)

**Estado:** READY_FOR_OWNER_APPROVAL. Nada foi carregado. Nenhum `modprobe` foi executado.

## Objetivo
Habilitar o laboratório local em network namespaces `fwc-lab-*` (pares veth) para testes COMPORTAMENTAIS:
`PASS_BEHAVIORAL` de conformidade (NAT UDP/TCP/ICMP), ciclo de vida da VPN (P3) e escrita de regras com commit-confirmed — sempre fora do namespace raiz.

## Por que veth
Pares veth são a única forma de ligar namespaces isolados entre si sem tocar as interfaces reais. Sem veth, qualquer teste de tráfego precisaria
de interfaces/bridges no namespace raiz (proibido) ou de um LAB externo (indisponível).

## Estado atual (coletado em 2026-11-21, somente leitura)
| Item | Valor |
|---|---|
| `veth` carregado | **não** (`lsmod`) |
| módulo disponível | sim: `/lib/modules/6.8.0-147-generic/kernel/drivers/net/veth.ko.zst` |
| `br_netfilter` carregado | **não** — e continuará não carregado |
| módulos carregados | 141 (`lsmod`), fingerprint `kernel_modules` em `/root/fw-discovery/snapshots/POST-*` |

## O que mudaria
- `+ veth` em `lsmod` (1 módulo; sem parâmetros). Criação de pares veth **somente** com `ip -n fwc-lab-*`.

## O que NÃO mudaria
Ruleset, rotas, `ip rule`, interfaces do namespace raiz, sysctl, tc, XDP, VPN, serviços, `br_netfilter`, `bridge`, `nf_*` (verificado pelo `kmod_guard`
antes de cada comando de LAB: `NEVER_AUTOLOAD` inclui `br_netfilter`).

## Riscos
- Baixo: veth não altera o caminho de pacotes existente. Risco residual = autoload indireto de outros módulos por comandos de LAB (INC-001);
  mitigado pelo `fwcontrol.kmod_guard` (bloqueia comandos que autocarregam módulos fora da lista).

## Prova de que `br_netfilter` continua ausente
1. Antes: `tools/fw-snapshot capture` (kernel_modules) + `lsmod | grep -c br_netfilter` = 0.
2. `modprobe veth` (única ação).
3. Depois: `fw-snapshot compare` → diferença esperada **apenas** `+veth` em kernel_modules; `lsmod | grep -c br_netfilter` = 0.

## Rollback / remoção
`ip netns list | grep '^fwc-lab-' | xargs -r -n1 ip netns del` e então `modprobe -r veth` (só se nenhum veth existir).
Comparação final do fingerprint deve voltar a `kernel_modules SAME` em relação ao "antes".
