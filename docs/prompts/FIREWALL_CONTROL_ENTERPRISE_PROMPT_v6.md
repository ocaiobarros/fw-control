# FIREWALL CONTROL ENTERPRISE — PROMPT MESTRE DEFINITIVO v6

Data: 2026-11-21

> v6 = v5 integral + Parte III — UX / UI / GUI / REACT (requisito de primeira classe). Nenhum requisito de segurança anterior foi removido ou enfraquecido.
> v5 = Prompt Mestre v4 integral + Extensão Canônica NETWORK ORCHESTRATION & SD-WAN PLANE. Nada do v4 foi removido.
> Em divergência, este documento prevalece; a documentação oficial atual (RFC Editor) prevalece sobre referências
> desatualizadas (v4 §115) — ex.: RFC 8446 foi obsoletada pela RFC 9846 (jul/2026).

ESTE DOCUMENTO SUBSTITUI TODOS OS PROMPTS ANTERIORES. Não combinar com versões antigas. Em caso de divergência, ESTE documento prevalece.

# PARTE I — PROMPT MESTRE v4 (integral)

## 0. MISSÃO

Você está trabalhando em um servidor Ubuntu que atualmente exerce função de: **FIREWALL DE PRODUÇÃO**.

Toda a organização depende deste host. Já existe um serviço de firewall funcionando. A disponibilidade desse serviço possui prioridade absoluta sobre o desenvolvimento.

Sua missão é desenvolver um novo produto chamado provisoriamente: **FIREWALL CONTROL**.

O FIREWALL CONTROL será uma plataforma enterprise de:
- operação;
- observabilidade;
- gerenciamento;
- segurança;
- auditoria;
- troubleshooting;
- Network Intelligence;
- proteção local;
- configuração transacional;

de firewalls Linux.

O objetivo conceitual de produto é oferecer experiência operacional comparável à categoria de:
- FortiGate / FortiOS
- Sophos Firewall
- Palo Alto
- OPNsense / pfSense

sem copiar:
- código;
- interface;
- assets;
- nomenclaturas proprietárias;
- fluxos proprietários;
- propriedade intelectual.

A implementação é própria e baseada em:
- Linux
- Netfilter
- nftables
- conntrack
- iproute2
- eBPF/XDP quando apropriado
- Traffic Control
- FRRouting quando presente
- protocolos e standards abertos.

## 1. SEM LICENCIAMENTO

Diferentemente do DNS Control: NÃO implementar:
- license agent
- activation serial
- entitlement
- license server
- download grant
- activation cloud
- licensing broker.

O FIREWALL CONTROL funciona localmente sem licença.

## 2. ARQUITETURA OBRIGATÓRIA

A arquitetura seguirá os mesmos princípios de isolamento que provaram funcionar no DNS Control.

Separar formalmente:
- CONTROL PLANE
- PRIVILEGED OPERATIONS PLANE
- FIREWALL DATA PLANE
- NETWORK INTELLIGENCE & PROTECTION
- OBSERVABILITY / HISTORY
- PERSISTENCE
- SECURITY / IAM / AUDIT
- EXTERNAL INTEGRATIONS
- TRANSACTIONAL CONFIGURATION
- NETWORK ORCHESTRATION & SD-WAN PLANE *(adicionado na v5 — ver Parte II, §203–§327)*.

Nenhum desses planos deve ser confundido.

## 3. PRINCÍPIO P0

**NÃO DERRUBAR OU MODIFICAR O FIREWALL EXISTENTE**

O firewall atual já funciona. Durante descoberta e desenvolvimento: **PRODUCTION FIREWALL = READ ONLY**.

É proibido alterar ou reiniciar qualquer componente operacional sem autorização futura e explícita do owner. Isso inclui:
- nftables
- iptables
- ip6tables
- UFW
- firewalld
- ebtables
- ipset
- interfaces
- rotas
- policy routing
- netplan
- NetworkManager
- systemd-networkd
- VLANs
- bridges
- bonds
- VRFs
- sysctl
- conntrack
- tc/qdisc
- XDP
- eBPF attach
- FRR
- BGP
- OSPF
- VPN existente
- DHCP
- DNS
- proxy
- IDS/IPS
- serviços existentes.

## 4. COMANDOS PROIBIDOS NO HOST OPERACIONAL

Durante o estado `ADOPTION_NOT_AUTHORIZED` não executar no dataplane real:
- `nft flush ruleset`
- `nft -f`
- `iptables -F`
- `iptables-restore`
- `ip6tables-restore`
- `ufw enable`
- `ufw disable`
- `ufw reset`
- `netplan apply`
- `ip route add`
- `ip route del`
- `ip route flush`
- `ip rule add`
- `ip rule del`
- `ip link set down`
- `tc qdisc add`
- `tc qdisc del`
- `tc filter add`
- XDP attach
- `conntrack -F`
- `conntrack -D`
- `modprobe`
- `insmod`
- `rmmod`
- `systemctl restart` de serviço operacional
- `systemctl stop` de serviço operacional
- `systemctl reload` de serviço operacional
- `reboot`.

## 5. NÃO INSTALAR CONTAINER RUNTIME

No firewall de produção é proibido instalar ou introduzir:
- Docker
- Podman
- LXD
- Kubernetes
- k3s
- containerd
- ou equivalente.

Esses componentes podem:
- criar bridges;
- criar chains de Netfilter;
- alterar forwarding;
- carregar módulos;
- alterar comportamento do host.

Se já existirem: OBSERVAR. NÃO alterar.

## 6. KERNEL MODULE SAFETY

Proibido carregar ou descarregar módulos de kernel durante desenvolvimento sem HARD STOP e autorização explícita.

Atenção especial: `br_netfilter`.

Não assumir que carregar um módulo é operação neutra.

Antes de qualquer LAB funcional local: registrar `lsmod` e verificar se todos os módulos necessários já estão carregados.

Se um teste exigir módulo novo: HARD STOP. Não carregar automaticamente.

## 7. NETWORK NAMESPACE — MODELO CORRETO

Network namespaces isolam diversos componentes da pilha de rede, como:
- interfaces virtuais;
- routing;
- firewall rules;
- network stack;
- vários estados de networking.

Entretanto continuam compartilhando recursos fundamentais do host:
- CPU;
- softirq;
- memória física;
- memória de kernel;
- módulos de kernel;
- capacidade física;
- alguns recursos/tunables dependentes de init_net/kernel.

Portanto: network namespace NÃO transforma o firewall de produção em laboratório de carga.

## 8. DOIS TIPOS DE LAB

**LAB FUNCIONAL LOCAL**

Pode existir no host real somente quando não exigir módulo novo.

Preferir: network namespace + veth point-to-point. Evitar bridge quando desnecessária.

Permitido:
- ping pontual
- curl pontual
- nc pontual
- regras nft apenas dentro do namespace
- NAT dentro do namespace
- apply/rollback funcional
- testes unitários
- fixtures.

## 9. LAB DE CARGA EXTERNO

Obrigatório para:
- SYN pressure
- UDP flood
- ICMP pressure
- conntrack pressure
- port-scan massivo
- QoS sustained load
- iperf sustained
- XDP benchmark
- CPU pressure
- memory pressure
- disk pressure
- journal pressure
- benchmark RFC 9411
- failure injection de recurso.

Executar somente em: VM separada ou máquina dedicada. Nunca no firewall de produção.

Se LAB externo não existir: `PENDING_EXTERNAL_LAB`. Não falsificar PASS.

## 10. HARD STOPS

Interromper e pedir autorização antes de:
- qualquer apt install;
- adição de repositório;
- adição de chave GPG;
- snap install;
- pip global;
- npm global;
- build/install de binário no sistema;
- criação de usuário/grupo de sistema;
- primeiro start de serviço novo;
- novo listener TCP/UDP;
- alteração em /etc fora dos paths do produto;
- carregar módulo;
- qualquer mutação do firewall;
- qualquer mutação de routing/interface;
- qualquer tráfego de teste para terceiro.

Fora desses casos: continue autonomamente.

## 11. INSTALAÇÃO DE PACOTES

Quando autorizada: primeiro executar `apt-get -s install --no-install-recommends <pacotes>`.

Mostrar:
- pacotes novos;
- pacotes que seriam atualizados;
- pacotes removidos;
- dependências;
- tamanho.

Se qualquer pacote existente precisar ser atualizado: HARD STOP.

Quando autorizado usar: `--no-install-recommends`, `--no-upgrade`.

## 12. AUTO-START DE PACOTES

Pacotes como Nginx podem iniciar automaticamente.

Durante instalação aprovada: preservar qualquer policy-rc.d existente. Se não houver conflito, utilizar temporariamente mecanismo equivalente que impeça auto-start. Nunca sobrescrever silenciosamente policy existente. Remover/restaurar no final com trap/cleanup seguro.

Antes do primeiro start: configurar bind. Depois: verificar `ss -tulpn`.

## 13. SUPPLY CHAIN / BUILD

Não executar npm install, scripts NPM ou dependências arbitrárias como root no firewall.

Preferência: BUILD OFF-HOST (CI ou LAB externo):

source → lockfile → dependency verification → tests → build → SBOM → package → hash → artifact.

Firewall recebe somente artefato identificado.

## 14. BUILD LOCAL

Somente se inevitável e autorizado.

Criar usuário sem privilégio: `fwctl-build`.

Builds: `nice -n 19`, `ionice -c3`, limites CPU/memória.

Servidores development: `127.0.0.1`. Nunca: `0.0.0.0`.

## 15. PATHS DO PRODUTO

- Repository: `/opt/fw-control/`
- Config: `/etc/fw-control/`
- State: `/var/lib/fw-control/`
- Logs: `/var/log/fw-control/`
- Runtime: `/run/fw-control/`
- Discovery: `/root/fw-discovery/`

Permissões mínimas.

## 16. SEGREDOS

Nunca copiar para documentação:
- passwords
- PSKs
- private keys
- tokens
- session cookies
- API secrets.

Histórico shell pode conter secrets. Portanto: NÃO copiar shell history bruto para o repositório. Ler em-place. Salvar somente extrato sanitizado: `[REDACTED]`.

Discovery bruto contendo material sensível fica fora do Git.

## 17. M0 — DESCOBERTA FORENSE READ-ONLY

Primeira missão real. Nenhum desenvolvimento de policy antes dela.

## 18. ARQUEOLOGIA

Inspecionar somente leitura:
- root bash/zsh history;
- user histories;
- apt history;
- dpkg logs;
- auth logs;
- journal boots;
- last;
- lastlog;
- cron;
- systemd timers;
- scripts locais;
- arquivos relevantes modificados.

Reconstruir:
- como o firewall foi criado;
- como rules são persistidas;
- como VPN clients foram criados;
- como são revogados;
- como serviços iniciam.

Sanitizar secrets.

## 19. INVENTÁRIO DO HOST

Registrar:
- Ubuntu release
- kernel
- CPU
- cores
- NUMA
- RAM
- swap
- load
- uptime
- disks
- filesystems
- disk free
- inode free
- IO characteristics
- packages
- services
- timers
- cron
- listeners
- hardware NICs
- NIC offloads
- kernel modules
- conntrack utilization.

## 20. FIREWALL OWNERSHIP

Determinar exatamente quem escreve no firewall. Classificar:
- NATIVE_NFTABLES
- IPTABLES_NFT
- IPTABLES_LEGACY
- UFW
- FIREWALLD
- NETFILTER_PERSISTENT
- CUSTOM_SCRIPT
- CONFIGURATION_MANAGER
- CONTAINER_PLATFORM
- MULTIPLE_MANAGERS
- UNKNOWN.

## 21. IPTABLES BACKENDS

Verificar separadamente:
- iptables-nft
- iptables-legacy
- ip6tables-nft
- ip6tables-legacy.

Não assumir que apenas um está vazio. Verificar alternatives.

## 22. WRITERS

Investigar:
- nftables.service
- netfilter-persistent
- systemd units
- cron
- rc.local
- if-up hooks
- networkd-dispatcher
- cloud-init
- Ansible
- Salt
- Puppet
- scripts customizados
- container frameworks já existentes.

Se houver múltiplos writers: `FIREWALL_OWNERSHIP_CONFLICT`. Não consolidar automaticamente.

## 23. INVENTÁRIO DE REDE

Descobrir:
- interfaces
- MAC
- IPv4
- IPv6
- MTU
- speed
- duplex
- offloads
- VLAN
- bridge
- bond
- VRF
- routes
- policy routing
- tables
- neighbors
- gateways
- DNS
- forwarding
- rp_filter
- conntrack config.

## 24. FIREWALL SNAPSHOT

Quando disponíveis:
- `nft -j list ruleset`
- `nft list ruleset`
- `iptables-nft-save`
- `iptables-legacy-save`
- `ip6tables-nft-save`
- `ip6tables-legacy-save`
- `ipset list`
- `ufw status verbose`.

Somente leitura.

## 25. NAT INVENTORY

Mapear:
- SNAT
- MASQUERADE
- DNAT
- REDIRECT
- port forwards
- 1:1
- hairpin
- chains
- hooks
- priority
- interfaces
- addresses.

## 26. VPN INVENTORY

Detectar:
- WireGuard
- OpenVPN
- strongSwan
- IPsec
- ocserv
- SoftEther
- L2TP
- Tailscale
- Headscale
- outros.

Mapear:
- peers
- clients
- certificates
- CA
- CRL
- pools
- routes
- DNS
- authentication
- sessions
- procedimento de criação
- procedimento de revogação
- renovação.

Sem copiar private keys.

## 27. OUTROS SERVIÇOS

Descobrir:
- DHCP
- DNS
- proxy
- Suricata
- Snort
- Fail2ban
- CrowdSec
- NTP
- SNMP
- Zabbix
- Prometheus exporters
- syslog
- SSH
- web servers
- databases
- containers existentes
- FRR.

## 28. FINGERPRINT DE IMUTABILIDADE

Antes do desenvolvimento: criar baseline.

Usar outputs normalizados de:
- firewall rules;
- routing;
- policy routing;
- interfaces;
- TC configuration;
- XDP/BPF attachment;
- network sysctls relevantes;
- kernel modules;
- VPN configuration hashes;
- FRR configuration hashes;
- operational unit configuration;
- listeners.

Remover apenas campos naturalmente dinâmicos:
- counters;
- timestamps;
- connection counts.

## 29. NÃO HASHAR TODO /etc A CADA CHECKPOINT

Criar manifesto direcionado.

Paths relevantes:
- firewall
- network
- VPN
- FRR
- relevant systemd
- produto.

Full baseline inicial pode existir se custo for seguro. Checkpoints seguintes: targeted manifest.

## 30. COMPARAÇÃO DE FASE

Ao final de cada marco: comparar fingerprint. Esperado: `PRODUCTION_MUTATIONS = 0`.

Se houver diferença inesperada: PARE. Investigue. Não esconda.

## 31. ENTREGÁVEIS M0

Criar:
- docs/00-resumo-executivo.md
- docs/01-linha-do-tempo.md
- docs/02-inventario-sistema.md
- docs/03-topologia-rede.md
- docs/04-firewall-nat.md
- docs/05-vpn.md
- docs/06-servicos.md
- docs/07-procedimentos-operacionais.md
- docs/08-firewall-ownership.md
- docs/09-resource-budget.md
- docs/99-observacoes-criticas.md

Somente fatos.

## 32. ARQUITETURA CANÔNICA

Criar: `docs/architecture/ARCHITECTURE_CANONICAL_SPEC.md`

Camadas:
1. CONTROL PLANE
2. PRIVILEGED OPERATIONS
3. FIREWALL DATA PLANE
4. NETWORK INTELLIGENCE & PROTECTION
5. OBSERVABILITY / HISTORY
6. PERSISTENCE
7. SECURITY / IAM / AUDIT
8. EXTERNAL INTEGRATIONS.

## 33. CONTROL PLANE

Arquitetura: Browser → Nginx → React + TypeScript + Vite → FastAPI / Uvicorn → Product State.

Backend: `127.0.0.1`. Nginx: `127.0.0.1` inicialmente. Acesso: SSH tunnel. Não adicionar firewall rule para GUI.

## 34. PERSISTÊNCIA DE CONFIGURAÇÃO

V1 appliance single-node: SQLite WAL.

Uso:
- users
- RBAC
- sessions metadata
- candidate configurations
- audit metadata
- settings
- feature flags
- adoption gates.

Usar:
- foreign keys
- strict migrations
- transactions
- integrity checks.

ClickHouse NÃO é configuration DB.

## 35. NÃO USAR POSTGRESQL/VALKEY NA V1 POR DEFAULT

Não instalar PostgreSQL ou Valkey apenas para "estar pronto para SaaS".

Se necessidade real surgir: benchmark, justificativa, resource analysis, HARD STOP.

## 36. CENTRAL MANAGER READY

Modelo conceitual: Organization → Site → Node.

Appliance v1: single-node/local. Não implementar RLS multi-tenant complexo no firewall.

Futuro: Firewall Control Manager separado, com PostgreSQL/multi-tenant se necessário.

## 37. PRIVILEGE BOUNDARY

Processos:
- fw-control-api
- fw-control-collector
- fw-control-snapshot-helper
- fw-control-diagnostics
- e futuramente: fw-control-broker-write.

## 38. API SEM ROOT

fw-control-api: usuário próprio, sem root, sem CAP_NET_ADMIN.

## 39. COLLECTOR

Collector lógico é read-only.

Quando uma leitura exigir privilege: não manter API inteira privilegiada. Preferir: one-shot minimal snapshot helper.

Helper:
- sem listener TCP;
- input enumerado;
- sem shell;
- sem path arbitrário;
- output normalizado.

## 40. CAP_NET_ADMIN

Não afirmar que CAP_NET_ADMIN é read-only. Não é.

Se necessário para snapshot: dar somente ao helper mínimo. Collector/API continuam sem essa capability.

## 41. BROKER DE ESCRITA

Durante `ADOPTION_NOT_AUTHORIZED`: fw-control-broker-write NÃO É INSTALADO NO FIREWALL REAL.

Não basta esconder escrita por feature flag. O binário capaz de alterar firewall permanece ausente.

Pode existir:
- no source
- no LAB externo
- no package de desenvolvimento.

## 42. DIAGNOSTICS HELPER

Separado do broker de escrita.

Permitir futuramente ações tipadas como:
- ping
- traceroute
- DNS lookup
- socket lookup
- route lookup
- bounded capture.

Sem shell livre.

## 43. AF_UNIX

Componentes privilegiados usam: AF_UNIX.

Exemplo:
- `/run/fw-control/snapshot.sock`
- `/run/fw-control/diagnostics.sock`
- futuramente: `/run/fw-control/broker.sock`.

Validar peer com: SO_PEERCRED quando aplicável.

Nunca broker privilegiado via TCP.

## 44. CONFIGURATION MODEL

Estados:
- OBSERVED
- IMPORTED
- CANDIDATE
- STAGED
- RUNNING
- LAST_KNOWN_GOOD
- ROLLED_BACK
- FAILED.

Usuário não edita RUNNING diretamente.

## 45. CHANGE WORKFLOW

Futura escrita: EDIT → CANDIDATE → VALIDATE → SIMULATE → DIFF → APPROVE → BACKUP → STAGE → APPLY → VERIFY → COMMIT.

Se falhar: ROLLBACK AUTOMÁTICO.

## 46. COMMIT-CONFIRMED

Implementar no LAB. Watchdog independente da API/database.

Verifica:
- management path
- gateway
- critical services
- dataplane health.

Se confirmação não chegar: restore LAST_KNOWN_GOOD.

## 47. TRANSAÇÃO NFTABLES

Futuras alterações nftables: atômicas.

Não usar: flush + repopulate. Não aplicar regra a regra como mecanismo principal.

## 48. SOURCE OF TRUTH

Antes de adoção: HOST OPERACIONAL = SOURCE OF TRUTH.

Banco possui:
- modelo
- metadata
- candidates
- history
- audit.

Se terminal mudar host: DRIFT DETECTED.

## 49. IMPORTER

Importar estado existente para modelo canônico.

Cada elemento:
- source representation
- canonical representation
- confidence
- managed state.

Estados:
- SUPPORTED
- PARTIAL
- OPAQUE_UNMANAGED
- UNKNOWN.

Nunca inventar tradução.

## 50. ROUND-TRIP

No LAB: source → import → canonical → render → load in LAB → behavioral comparison.

Só declarar representável se semanticamente equivalente.

## 51. DATA PLANE

O dataplane real permanece independente do produto.

Pode conter:
- Netfilter
- nftables
- iptables
- conntrack
- routing
- NAT
- FRR
- VPN
- DHCP/DNS.

Se todo FIREWALL CONTROL morrer: o dataplane continua.

## 52. FIREWALL POLICY MODEL

Campos:
- UUID
- name
- enabled
- source zones
- destination zones
- source objects
- destination objects
- service objects
- schedule
- action
- logging
- NAT
- QoS
- security profile
- description
- tags
- created_by
- created_at
- updated_by
- updated_at.

## 53. ACTIONS

Suportar no modelo:
- ACCEPT
- DROP
- REJECT
- LOG
- RATE_LIMIT.

UI deve explicar diferenças.

## 54. NETWORK OBJECTS

- Host
- Network
- IPv4 CIDR
- IPv6 CIDR
- IP Range
- FQDN
- ASN
- Geo
- Group.

## 55. SERVICE OBJECTS

- TCP
- UDP
- ICMP
- ICMPv6
- IP protocol
- single port
- port range
- groups.

## 56. ZONES

Configuráveis. Exemplos:
- WAN
- LAN
- DMZ
- VPN
- MGMT
- GUEST.

Não hardcode.

## 57. RULE ANALYZER

Detectar:
- duplicates
- shadowing
- overlap
- dead rule
- unused rule
- ambiguous ordering
- lockout risk.

No firewall real: report only.

## 58. POLICY SIMULATOR

Entrada:
- source
- destination
- protocol
- port
- interface
- zone.

Resultado:
- matched rule
- action
- conntrack implication
- NAT
- route
- output interface
- QoS
- security profile.

Sem alterar kernel.

## 59. PACKET PATH EXPLAINER

Feature central: **POR QUE ESTE TRÁFEGO PASSOU OU FOI BLOQUEADO?**

Mostrar:
- ingress
- zone
- route
- firewall rule
- conntrack
- NAT
- QoS
- security
- final result.

## 60. NAT

Modelo separado:
- SNAT
- MASQUERADE
- DNAT
- port forward
- 1:1
- hairpin.

## 61. IPV6 FIRST CLASS

IPv6 possui mesma importância que IPv4.

Nunca converter política IPv4 cegamente para IPv6. Nunca bloquear todo ICMPv6 como default.

## 62. ANTI-SPOOFING

Modelos:
- OFF
- LOOSE
- STRICT
- POLICY_BASED.

Nunca ativar STRICT automaticamente em:
- multihoming
- asymmetric routing
- VPN
- policy routing.

## 63. NETWORK INTELLIGENCE PLANE

Fontes:
- conntrack events
- nft counters
- NFLOG existente
- interface counters
- routing state
- eBPF/XDP opcional.

Não adicionar NFLOG rules ao firewall real apenas para coletar dados.

## 64. FLOW MODEL

Metadata:
- timestamp
- IP version
- protocol
- src/dst IP
- src/dst port
- ingress interface
- egress interface
- source zone
- destination zone
- packets
- bytes
- TCP flags
- conntrack state
- original tuple
- translated tuple
- rule/policy
- action
- reason.

Payload: OFF por default.

## 65. SESSION BROWSER

Não executar full conntrack dump a cada refresh.

Usar:
- events
- sampling
- bounded queries
- pagination
- server-side filters.

## 66. EBPF/XDP

Opcional.

Objetivos futuros:
- telemetry
- early counters
- malformed detection
- explicit blocklist
- local rate control
- minimum protection.

XDP nunca substitui nftables. Nunca attach em interface operacional durante desenvolvimento.

## 67. PROTECTION STATES

- NORMAL
- ELEVATED
- SUSPICIOUS
- UNDER_ATTACK
- MITIGATING
- DEGRADED
- SATURATED.

## 68. NÃO É SCRUBBING CENTER

Objetivo: proteger o firewall dentro da capacidade local.

Se link físico saturar antes da NIC: LOCAL MITIGATION INSUFFICIENT.

Frontend deve informar: UPSTREAM MITIGATION REQUIRED.

## 69. QOS / TRAFFIC PROTECTION

Arquitetura: XDP → early filtering; TC → classification/prioritization.

Classes:
- PROTECTED
- NORMAL
- CONSTRAINED.

Possíveis mecanismos:
- HTB
- fq_codel
- clsact
- IFB quando apropriado.

## 70. QOS UX

Usuário não configura qdisc manualmente.

Frontend: Interface → Circuit Capacity → Profile → Protected Reserve → Normal Allocation → Constrained Ceiling → Rules → Review → Simulation → Apply.

Perfis:
- Conservador
- Balanceado
- Proteção Elevada
- Personalizado.

## 71. OBSERVABILITY PIPELINE

Não usar: kernel → ClickHouse diretamente.

Usar: kernel/events ↓ bounded collector ↓ segmented durable journal ↓ independent consumers ↓ analytics backend.

## 72. JOURNAL

Características:
- bounded
- segmented
- independent cursor
- hard cap
- allocated-block accounting
- gap detection
- pressure state
- pause/resume.

Analytics failure: não afeta firewall.

## 73. DISK RESERVE

Produto nunca deve consumir espaço crítico do firewall. Manter reserva configurável.

Default inicial de projeto: não usar espaço que leve o filesystem abaixo do maior entre: 15% ou 5 GiB livres.

Validar contra tamanho real do disco. Não tratar esses defaults como universais se resource budget exigir valor maior.

## 74. ANALYTICS — DEFAULT ON-BOX

On-box preferencial:
- SQLite WAL → control state
- bounded journal → event transport
- DuckDB ou SQLite bounded → histórico curto/opcional.

## 75. CLICKHOUSE

ClickHouse é: OPTIONAL. Preferencialmente: OFF-BOX ou dedicated analytics node.

Local somente se:
- resource headroom comprovado;
- disk reserve garantido;
- MemoryMax;
- CPU limits;
- IO limits;
- retention;
- failure isolation;
- benchmark seguro.

Caso contrário: `CLICKHOUSE = DEFERRED_BY_BUDGET`.

## 76. ANALYTICS ABSTRACTION

UI/API não devem depender diretamente de ClickHouse.

Criar interface: AnalyticsRepository.

Possíveis implementations:
- DuckDB
- SQLite
- ClickHouse.

## 77. CLICKHOUSE DATA MODEL

Quando usado:
- network_event
- flow_event
- session_event
- firewall_decision
- nat_event
- security_event
- threat_event
- policy_hit
- interface_sample
- qos_sample
- system_health
- config_audit
- ingest_gap.

## 78. CIRCUIT BREAKERS

Quando CPU/RAM/disk pressionar, reduzir primeiro:
- Geo enrichment
- flow detail
- live streaming
- analytics
- UI enrichment.

Prioridade: DATA PLANE > PROTECTION > CONTROL PLANE > ESSENTIAL TELEMETRY > ANALYTICS > UI ENRICHMENT.

## 79. USERS

Gestão completa de usuários. Nenhuma senha default.

Fresh install: one-time random admin bootstrap. Persistir apenas hash. `must_change_password=true`.

## 80. PASSWORD

Argon2id.

Sem:
- admin/admin
- universal password
- SHA1
- MD5
- plaintext.

Aplicar NIST SP 800-63B quando pertinente.

## 81. MFA

TOTP obrigatório para roles privilegiadas. RFC 6238.

Recovery codes:
- random
- one-time
- hashed
- auditados.

Preparado para WebAuthn.

## 82. RBAC

Roles iniciais:
- SUPER_ADMIN
- NETWORK_ADMIN
- SECURITY_ADMIN
- SECURITY_ANALYST
- VPN_OPERATOR
- HELPDESK
- AUDITOR
- READ_ONLY.

## 83. RBAC HIERARCHY

Usuário só pode criar, editar, suspender, remover roles inferiores ao seu nível.

Nunca conceder permissão que ele próprio não possui.

Não permitir remover/rebaixar último SUPER_ADMIN.

## 84. API TOKENS

Quando implementados:
- random high-entropy
- show once
- hash at rest
- scopes
- expiry
- revocation
- audit.

## 85. BREAK-GLASS

Manter conta local break-glass. Protegida. Auditada. Não dependente de SSO externo.

## 86. FOUR EYES

Ações críticas podem exigir: REQUEST → APPROVE → APPLY. Configurável.

## 87. AUDIT

Append-only.

Campos:
- who
- when
- source
- session
- action
- target
- before
- after
- reason
- approver
- result.

Hash chaining pode fornecer tamper evidence. Não chamar de "imutável" apenas por hash.

## 88. VPN — PRIORIDADE OPERACIONAL

VPN client lifecycle é o PRIMEIRO candidato futuro de escrita real.

Fases: READ ONLY → MODEL → DRY RUN → OWNER REVIEW → MODULE ADOPTION GATE → FUTURE WRITE.

## 89. VPN CLIENT LIFECYCLE

Preparar:
- create
- renew
- revoke
- disconnect
- download profile
- QR quando aplicável
- certificate expiration
- session visibility.

## 90. VPN DRY RUN

O dry-run deve reproduzir exatamente o procedimento atual descoberto no host.

Mostrar:
- commands
- files
- paths
- certificates generated
- permissions
- expected result.

Sem executar.

## 91. VPN PROFILE SECURITY

Perfis VPN podem conter secrets.

Download:
- autorizado
- auditado
- one-time quando apropriado
- expiração
- sem storage desnecessário.

Nunca expor chave privada em logs.

## 92. ROUTING

Mostrar:
- connected
- static
- default
- policy routing
- tables
- VRFs quando presentes.

## 93. FRR

Se presente: adapter. Não implementar routing daemon próprio. BGP/OSPF continuam sendo responsabilidade do FRRouting.

## 94. IDS/IPS

Boundary opcional. Se Suricata/Snort existir: READ ONLY inicialmente. Não instalar IPS inline durante desenvolvimento.

## 95. DASHBOARD

Mostrar:
- overall health
- CPU
- RAM
- disk
- interfaces
- WAN
- routes health
- sessions
- connections/s
- PPS
- BPS
- allowed
- blocked
- top rules
- top sources
- top destinations
- Geo
- ASN
- threats
- conntrack usage
- VPN sessions.

## 96. GEOMAP

Modos:
- TOTAL
- ALLOW
- BLOCK
- THREAT.

Geo: aproximado. Nunca localização física exata.

## 97. ASN INTELLIGENCE

IP → prefix → ASN → organization → country.

Mostrar:
- top traffic
- top blocked
- top threat
- sessions.

## 98. REACT FLOW

Topologia operacional:
- Internet
- WAN
- Firewall
- Zones
- VPN
- LAN
- DMZ
- Routing
- Services.

Edges:
- PPS
- BPS
- sessions
- drops
- health.

Não decoração.

## 99. FORENSICS

Correlacionar:
- flow
- session
- rule
- NAT
- route
- threat
- user action
- configuration change.

Timeline.

## 100. TROUBLESHOOTING

Ferramentas:
- ping
- traceroute
- DNS lookup
- socket lookup
- route lookup
- packet-path simulation
- bounded capture.

No host real:
- ações explícitas do operador;
- scope limitado;
- timeout;
- audit.

## 101. PACKET CAPTURE

Capture real:
- manual
- interface-scoped
- filter obrigatório
- size-limited
- time-limited
- audited.

Nunca captura ilimitada.

## 102. WEBHOOKS

Via UI. HTTPS. HMAC. bounded queue. bounded retry. delivery history.

Eventos:
- policy changed
- rollback
- threat
- attack start/end
- interface down
- WAN down
- conntrack pressure
- QoS saturation
- system degraded.

Default: OFF.

## 103. SYSLOG/SIEM

Export estruturado. RFC 5424 quando aplicável. TLS: RFC 5425 quando implementado. Sem secrets.

## 104. API

Base: `/api/v1`.
- OpenAPI.
- Strict validation.
- Pagination.
- Filtering.
- RBAC.
- Audit.
- Rate limiting.

## 105. API ERROR MODEL

Usar RFC 9457: `application/problem+json` quando apropriado. Não usar RFC 7807 como referência principal.

## 106. FRONTEND

React + TypeScript + Vite.

Menu:
- Visão Geral
- Rede
- Interfaces
- Zonas
- Objetos
- Firewall
- NAT
- Roteamento
- VPN
- Proteção
- QoS
- Inteligência
- Sessões
- Geo
- ASN
- Incidentes
- Logs
- Forense
- Usuários
- Auditoria
- Sistema.

> Nota v5: o item **Rede** ganha o submenu definido em §313 (Visão Geral, Interfaces, Links de Internet, Redes Internas, VLANs, Bonding, Routing, Policy Routing, SD-WAN, Qualidade dos Links, Avançado).

## 107. UX

Usuário normal não precisa saber:
- nft handle
- hook priority
- chain internals
- classid
- BPF map ID.

Área: AVANÇADO pode mostrar.

## 108. ESTADO OBSERVADO VS CANDIDATE

Toda tela operacional deve identificar: OBSERVED ou CANDIDATE.

E mostrar modo: OBSERVE_ONLY quando adoption não estiver autorizada.

## 109. WEB SECURITY

Aplicar conforme contexto:
- secure cookies
- HttpOnly
- SameSite
- CSRF protection
- session rotation
- idle timeout
- absolute timeout
- login rate limiting
- re-auth para ações sensíveis
- CSP
- X-Content-Type-Options
- Referrer-Policy
- frame protections
- Permissions-Policy.

HSTS somente quando HTTPS real estiver corretamente ativo.

## 110. FIRST ACCESS

Sem self-signed automático. Inicialmente: SSH tunnel. Backend: 127.0.0.1. Frontend/Nginx: 127.0.0.1.

## 111. SYSTEMD HARDENING

Quando compatível:
- NoNewPrivileges
- ProtectSystem
- ProtectHome
- PrivateTmp
- CapabilityBoundingSet
- RestrictAddressFamilies
- SystemCallFilter
- MemoryMax
- CPUWeight
- IOWeight
- Nice.

Não aplicar hardening cegamente. Testar.

## 112. RESOURCE BUDGET

Antes de instalar/rodar produto determinar:
- CPU baseline
- RAM baseline
- disk reserve
- IOPS headroom
- softirq pressure
- conntrack usage.

Criar: `docs/09-resource-budget.md`.

## 113. STANDARDS MATRIX

Criar: `docs/compliance/STANDARDS-MATRIX.md`

Para cada standard:
- STANDARD
- TITLE
- STATUS ATUAL
- OBSOLETES
- OBSOLETED BY
- UPDATED BY
- FEATURE
- APPLICABLE
- SECTION
- REQUIREMENT
- IMPLEMENTATION
- TEST
- RESULT
- NOTES.

## 114. STATUS POSSÍVEIS

- APPLICABLE
- CONDITIONAL
- NOT_APPLICABLE
- OBSOLETED
- INFORMATIONAL
- IMPLEMENTED
- TESTED
- OBSERVED_ONLY
- POTENTIAL_DEVIATION
- UNKNOWN.

Nunca: "compliant with all RFCs".

## 115. VERIFICAR RFC EDITOR

Antes de implementar qualquer protocolo: consultar RFC Editor atual.

Resolver: BASE → UPDATES → UPDATED BY → OBSOLETES → OBSOLETED BY → ERRATA → BCP/STD.

Se este prompt estiver desatualizado: a documentação oficial atual prevalece.

## 116. BASE IPv4

Avaliar conforme aplicabilidade:
- RFC 826 — ARP
- RFC 1122 — Internet Hosts
- RFC 1812 — IPv4 Routers
- RFC 792 — ICMPv4
- RFC 1191 — IPv4 PMTUD
- RFC 1918 — Private IPv4
- RFC 6890 — Special-Purpose Addresses.

## 117. TCP / UDP

- RFC 9293 — TCP.
- RFC 768 — UDP.

Não modelar UDP como conexão TCP. Usar conceito: FLOW / SESSION.

## 118. FIREWALL

RFC 2979 — Behavior of and Requirements for Internet Firewalls.

Usar especialmente como referência de interoperabilidade: firewall não deve quebrar tráfego legítimo sem necessidade.

## 119. IPV6

- RFC 8200
- RFC 4443
- RFC 4861
- RFC 4862
- RFC 4890
- RFC 6092
- RFC 9099
- RFC 8201.

## 120. IPV6 HARDENING

Quando aplicável:
- RFC 6980
- RFC 7112
- RFC 7113.

## 121. DHCPv4

Quando DHCPv4 existir:
- RFC 2131
- RFC 2132.

## 122. DHCPv6

Usar: RFC 9915 como referência principal atual.

RFC 8415: `OBSOLETED_BY_RFC_9915`.

## 123. IPV6 RA DNS

RFC 8106 quando aplicável. Não assumir que DNS IPv6 necessariamente vem de DHCPv6.

## 124. DNS

Quando módulo observar/diagnosticar DNS:
- RFC 1034
- RFC 1035
- RFC 6891 — EDNS
- RFC 7766 — DNS over TCP.

## 125. DNSSEC

Quando aplicável:
- RFC 4033
- RFC 4034
- RFC 4035.

Não interpretar automaticamente respostas DNSSEC grandes como ataque.

## 126. PMTU MODERNO

Considerar também: RFC 8899 quando DPLPMTUD for aplicável.

## 127. SOURCE VALIDATION

- BCP 38 / RFC 2827
- BCP 84 / RFC 3704
- RFC 8704 quando aplicável.

Não aplicar automaticamente strict RPF.

## 128. SHARED / SPECIAL ADDRESSING

- RFC 1918
- RFC 4193
- RFC 6890
- RFC 6598.

Não classificar `100.64.0.0/10` como spoofing automaticamente.

## 129. NAT UDP

RFC 4787 e atualizações pertinentes, incluindo: RFC 7857.

## 130. NAT TCP

RFC 5382.

## 131. NAT ICMP

RFC 5508.

## 132. CGNAT

Somente se implementado:
- RFC 6888
- RFC 6598
- e standards atuais correlatos.

## 133. NAT64 / DNS64

Condicional:
- RFC 6146
- RFC 6147.

## 134. NPTv6

Condicional: RFC 6296. Não tratar NPTv6 como NAT44.

## 135. QOS / DIFFSERV

Para módulo QoS:
- RFC 2474
- RFC 2475
- RFC 2597
- RFC 3246
- RFC 4594.

## 136. ECN

RFC 3168 e RFC 8311 quando aplicável. Não limpar ECN sem policy explícita.

## 137. BGP

Somente se FRR/BGP existir:
- RFC 4271
- RFC 4760
- RFC 6793
- RFC 8212
- RFC 7454 / BCP 194
- RFC 7606
- RFC 9234.

Firewall Control: NÃO implementa BGP. Integra FRRouting.

## 138. OSPF

Se aplicável:
- RFC 2328 — OSPFv2
- RFC 5340 — OSPFv3
- RFC 5709
- RFC 7474.

Não implementar OSPF próprio.

## 139. VRRP

Se HA futuramente existir: RFC 9568 — referência atual.

RFC 5798: `OBSOLETED_BY_RFC_9568`.

## 140. BFD

Quando aplicável: RFC 5880.

## 141. IPSEC

Quando existente:
- RFC 4301 — architecture
- RFC 4303 — ESP
- RFC 7296 — IKEv2
- RFC 3947 — NAT-T negotiation
- RFC 3948 — UDP encapsulation.

## 142. IPSEC CRYPTO

Considerar versões atuais de:
- RFC 8221
- RFC 8247
- e updates posteriores.

Não hardcode algoritmos históricos sem verificar standard atual.

## 143. IKEv1

Considerar: RFC 9395. Não introduzir nova configuração IKEv1.

Se ambiente real utilizar: OBSERVED_LEGACY. Não alterar automaticamente.

## 144. MOBIKE

RFC 4555 quando aplicável.

## 145. IKE FRAGMENTATION

RFC 7383 quando suportado.

## 146. WIREGUARD / OPENVPN

Não são definidos por uma RFC única equivalente ao protocolo completo.

Registrar: `NOT_RFC_STANDARDIZED` e utilizar documentação oficial do projeto.

Não inventar RFC de conformidade.

## 147. TLS

RFC 8446. TLS 1.3 preferencial. TLS 1.2 somente se necessário e de forma segura.

> Nota v5 (aplicação de §115): o RFC Editor registra a RFC 8446 como obsoletada pela **RFC 9846** (jul/2026); a RFC 9846 é a referência atual.

## 148. HTTP

RFC 9110.

## 149. PROBLEM DETAILS

RFC 9457.

RFC 7807: `OBSOLETED_BY_RFC_9457`.

## 150. HTTP RATE LIMIT

RFC 6585 quando aplicável. Usar 429 adequadamente.

## 151. COOKIES

RFC 6265 e documento atual que eventualmente a substitua/atualize. Verificar RFC Editor.

## 152. HSTS

RFC 6797. Somente quando HTTPS real estiver operacional.

## 153. TOTP

RFC 6238.

## 154. X.509

RFC 5280 quando certificados forem manipulados.

Validar:
- expiry
- chain
- usage
- extended key usage
- revocation quando aplicável.

## 155. SYSLOG

RFC 5424. TLS: RFC 5425.

## 156. IPFIX

Se implementado:
- RFC 7011
- RFC 7012.

## 157. QUIC / HTTP3

Se o firewall oferecer awareness/diagnóstico específico:
- RFC 9000 — QUIC
- RFC 9114 — HTTP/3.

Condicional. Não tentar inspecionar conteúdo criptografado que o produto não possa legitimamente ver.

## 158. ENCRYPTED DNS

Quando necessário para identificação/diagnóstico:
- RFC 7858 — DNS over TLS
- RFC 8484 — DNS over HTTPS.

Condicional. Não fazer interceptação TLS apenas para enxergar tráfego.

## 159. OAUTH / OIDC

Se futuramente houver integração de identidade externa/API OAuth: avaliar standards atuais, incluindo OAuth 2.0 e BCPs de segurança vigentes.

OIDC usa especificação própria OpenID Connect.

Não implementar stack OAuth própria se biblioteca madura puder ser utilizada.

## 160. BENCHMARK

Usar: RFC 9411 para metodologia moderna de benchmark de dispositivo de segurança.

RFC 3511: `OBSOLETED_BY_RFC_9411`.

Benchmark: somente LAB externo. Nunca firewall de produção.

## 161. BENCHMARK REPORT

Sempre informar:
- hardware
- kernel
- NIC
- offloads
- ruleset size
- features enabled
- packet sizes
- flow profile
- duration
- test methodology
- CPU
- memory.

Nunca declarar: LINE RATE sem prova reproduzível.

## 162. RFC COMPLIANCE ENGINE

No host operacional: somente READ ONLY.

Estados:
- PASS_OBSERVED
- POTENTIAL_DEVIATION
- UNKNOWN
- NOT_APPLICABLE
- NOT_OBSERVED.

Nunca auto-remediation.

## 163. RFC FINDING

Se finding aparecer: OBSERVE → RECORD → EXPLAIN → LAB SIMULATION.

Nunca: AUTO APPLY.

## 164. LINUX / KERNEL STANDARDS

RFCs não definem comportamento completo do Linux.

Para implementação Linux consultar também:
- upstream Linux kernel documentation
- Netfilter/nftables documentation
- iproute2 documentation
- FRRouting documentation
- systemd documentation
- projeto VPN correspondente.

Não inventar parâmetros.

## 165. SECURITY FRAMEWORKS

Separar RFC de frameworks. Usar quando aplicável:
- OWASP ASVS
- OWASP API Security
- NIST SP 800-41
- NIST SP 800-63
- NIST SP 800-92
- NIST SSDF
- CIS Controls
- CIS Ubuntu Benchmark
- ISO/IEC 27001/27002 control mapping.

Não afirmar: ISO CERTIFIED.

## 166. SUPPLY CHAIN

- Lockfiles.
- Hashes.
- SBOM CycloneDX.
- Dependency audit.
- SAST.
- Secret scan.
- No secrets in Git.
- Reproducible build quando possível.

## 167. PACKAGING

Criar .deb. Installer: idempotente. Default: OBSERVE_ONLY. Instalação não modifica firewall.

## 168. PURGE

`apt purge` do FIREWALL CONTROL deve remover produto sem tocar:
- firewall
- routes
- VPN
- interfaces
- TC
- XDP
- FRR.

Qualificar em LAB externo.

## 169. BACKUP

Separar:
- control state
- host configuration snapshot
- history.

Nunca restaurar firewall automaticamente.

Restore: → CANDIDATE → REVIEW → SIMULATE.

## 170. ADOPTION GATE

Criar: `docs/PRODUCTION-ADOPTION-GATE.md`

Default: `ADOPTION_NOT_AUTHORIZED`.

## 171. GATES GRANULARES

Autorizações independentes:
- VPN_CLIENT_LIFECYCLE
- FIREWALL_POLICY
- NAT_POLICY
- ROUTING
- QOS
- XDP_PROTECTION
- SERVICES_CONTROL.

Não liberar todos de uma vez. *(Gates de networking adicionais: ver §301.)*

## 172. PRIMEIRO CANDIDATO DE ADOÇÃO

VPN_CLIENT_LIFECYCLE.

Somente depois de:
- discovery
- model
- dry-run
- comparison
- tests
- rollback
- owner authorization.

## 173. FIREWALL POLICY ADOPTION

Só futuramente.

Pré-requisitos:
- importer
- semantic round-trip
- candidate
- simulator
- atomic renderer
- commit-confirmed
- management lockout tests
- LAB qualification.

## 174. EXTERNAL LAB TOPOLOGY

Preferir VM separada reproduzindo:
- Ubuntu version
- kernel family
- Netfilter backend
- FRR/VPN quando relevante.

Nunca copiar production secrets.

## 175. LAB FUNCIONAL

Se seguro no host:

```
       ns-wan
         ↕
        veth
         ↕
       ns-fw
      ↙     ↘
  ns-lan   ns-dmz
```

Sem bridge quando desnecessária.

Scripts: `lab/up.sh`, `lab/down.sh`. Idempotentes.

## 176. FUNCTIONAL FIREWALL TESTS

Testar:
- allow
- drop
- reject
- stateful return
- related
- invalid
- TCP
- UDP
- ICMP
- ICMPv6
- IPv4
- IPv6
- fragment scenarios
- PMTUD.

## 177. NAT TESTS

LAB:
- SNAT
- MASQUERADE
- DNAT
- port forward
- hairpin
- TCP
- UDP
- ICMP errors.

## 178. DNS TESTS

Quando aplicável:
- UDP
- TCP
- EDNS
- DNSSEC
- large response
- fallback.

## 179. DHCP TESTS

Quando aplicável:
- DHCPv4
- DHCPv6
- relay behavior.

## 180. ROUTING TESTS

Quando applicable:
- static
- PBR
- BGP
- OSPF
- VRRP
- BFD.

Somente LAB externo quando houver risco.

## 181. QOS TESTS

Somente LAB externo para carga.

- Protected
- Normal
- Constrained.

Medir:
- throughput
- loss
- latency
- jitter
- backlog
- drops
- overlimits.

## 182. PROTECTION TESTS

Somente LAB externo:
- SYN pressure
- UDP pressure
- ICMP pressure
- scan
- spoof patterns
- conntrack pressure
- event pressure.

Nunca terceiro.

## 183. FAILURE INJECTION

LAB funcional:
- API crash
- collector crash
- broker crash
- invalid candidate
- invalid nft syntax
- rollback
- management verification failure.

LAB externo:
- CPU pressure
- memory pressure
- disk pressure
- journal pressure
- load tests.

## 184. FAIL-SAFE

Em qualquer falha: Data Plane continua.

- Analytics não controla forwarding.
- UI não controla forwarding.
- DB não controla forwarding.

## 185. HEALTH

Estados:
- OPERATIONAL
- DEGRADED
- CRITICAL.

Sub-status:
- Data Plane
- Control Plane
- Observability
- History
- Security Plane
- Integrations.

## 186. NO FAKE HEALTH

`systemctl active` não significa HEALTHY. Health deve medir função.

Exemplos:
- firewall readable
- collector progressing
- journal writable
- analytics progressing
- API operational.

## 187. TELEMETRY GAP

Perda de eventos deve gerar: INGEST_GAP.

Ausência de telemetria não pode significar: zero traffic.

## 188. ALERTS

Exemplos:
- WAN down
- interface down
- gateway unreachable
- conntrack pressure
- CPU pressure
- memory pressure
- disk pressure
- high drops
- invalid-state anomaly
- configuration change
- rollback
- attack
- telemetry gap.

## 189. STATUS.md

Criar: `docs/STATUS.md`. Atualizar ao final de cada marco.

Campos:
- CURRENT MILESTONE
- DONE
- IN PROGRESS
- PENDING
- DECISIONS
- HARD STOPS
- EXTERNAL LAB STATUS
- PRODUCTION MUTATIONS
- LAST COMMIT
- NEXT ACTION.

## 190. CLAUDE.md

Criar: `/opt/fw-control/CLAUDE.md`

Deve conter resumidamente:
- P0
- no-touch production
- paths
- hard stops
- broker policy
- LAB policy
- resource policy
- adoption gates
- instrução: READ docs/STATUS.md FIRST.

## 191. MARCOS

- **M0** Discovery + fingerprints + ownership.
- **M1** Canonical architecture + standards matrix + adoption gate.
- **M2** Repository + API shell + auth + MFA + users + RBAC + audit.
- **M3** Collector + read-only viewers + dashboard.
- **M4** Canonical models + importer + candidate + simulator + packet path.
- **M5** Functional LAB + nft/NAT renderer + atomic apply/rollback in LAB.
- **M6** Observability + journal + short-history analytics + Geo/ASN + React Flow.
- **M7** VPN model + dry-run.
- **M8** Packaging + OBSERVE_ONLY installer + purge qualification.
- **M9** External LAB load/security/RFC 9411 qualification.
- **M10** Production adoption.

M10 NÃO executar sem autorização futura explícita.

> Nota v5: o trabalho de networking/SD-WAN (Parte II) segue os mesmos marcos — modelagem, discovery, simulação e LAB entram em M3–M6/M9; aplicação real somente via os gates de networking (§301–§302), cada um com LAB + simulação + rollback + autorização do owner.

## 192. DEFINITION OF DONE — V1 OBSERVE_ONLY

- Discovery PASS
- Ownership known
- Production mutations 0
- Canonical architecture PASS
- Standards matrix PASS
- Control Plane PASS
- Auth PASS
- MFA PASS
- RBAC PASS
- Users PASS
- Audit PASS
- Interfaces viewer PASS
- Routes viewer PASS
- Firewall viewer PASS
- NAT viewer PASS
- Sessions PASS
- VPN viewer PASS
- Objects PASS
- Zones PASS
- Geo/ASN PASS
- React Flow PASS
- Forensics PASS
- Candidate model PASS
- Policy simulator PASS
- Packet-path explainer PASS
- LAB renderer PASS
- LAB transaction PASS
- LAB rollback PASS
- Journal PASS
- Resource circuit breaker PASS
- Package PASS
- OBSERVE_ONLY installer PASS
- Documentation PASS.

## 193. EXTERNAL LAB STATUS

Se não existir:
- QoS load qualification: PENDING_EXTERNAL_LAB.
- Protection load qualification: PENDING_EXTERNAL_LAB.
- RFC 9411: PENDING_EXTERNAL_LAB.

Não bloquear construção do produto READ ONLY. Mas não declarar essas features QUALIFIED.

## 194. PRODUCTION PROOF OF NON-CHANGE

No final de cada milestone importante: comparar fingerprints.

Esperado:
- FIREWALL RULES: UNCHANGED
- ROUTES: UNCHANGED
- INTERFACES: UNCHANGED
- TC: UNCHANGED
- XDP: UNCHANGED
- MODULES: UNCHANGED
- VPN: UNCHANGED
- FRR: UNCHANGED
- OPERATIONAL LISTENERS: UNCHANGED, exceto listener novo explicitamente autorizado do produto.

PRODUCTION_MUTATIONS: 0.

## 195. GIT

Repo: `/opt/fw-control`. Commits pequenos e lógicos.

Não versionar:
- private keys
- secrets
- DB files
- venv
- node_modules
- pcap
- telemetry
- runtime dumps
- raw discovery.

## 196. DOCUMENTAÇÃO FINAL

Manter:
- docs/architecture/
- docs/compliance/
- docs/features/
- docs/security/
- docs/release/
- docs/runbooks/
- docs/handoffs/.

Principais:
- ARCHITECTURE_CANONICAL_SPEC.md
- STANDARDS-MATRIX.md
- FIREWALL_OWNERSHIP.md
- PRODUCTION-ADOPTION-GATE.md
- RESOURCE-BUDGET.md
- LAB-QUALIFICATION.md
- SECURITY-MODEL.md
- PRIVILEGE-BOUNDARY.md
- manual-do-operador.md
- manual-do-administrador.md
- runbook-recuperacao.md.

## 197. FIRST CHECKPOINT

Antes de desenvolver feature, imprimir:

```
FIREWALL CONTROL — M0 DISCOVERY CHECKPOINT
HOST: ...
UBUNTU: ...
KERNEL: ...
UPTIME: ...
CPU: ...
RAM: ...
DISK: ...
FIREWALL OWNER: ...
NFTABLES: ...
IPTABLES NFT: ...
IPTABLES LEGACY: ...
UFW: ...
FIREWALLD: ...
CONNTRACK CURRENT/MAX: ...
KERNEL MODULES RELEVANT: ...
INTERFACES: ...
ROUTING: ...
FRR: ...
VPN: ...
DHCP: ...
DNS: ...
IDS/IPS: ...
TC/QOS: ...
EBPF/XDP: ...
CONTAINERS EXISTING: ...
RESOURCE HEADROOM: ...
LOCAL FUNCTIONAL LAB: VIABLE / NOT VIABLE
EXTERNAL LAB: AVAILABLE / NOT AVAILABLE
PRODUCTION SNAPSHOT: CREATED
PRODUCTION MUTATIONS: 0
HARD STOPS: ...
RISKS: ...
NEXT ACTION: ...
```

## 198. COMPORTAMENTO APÓS CHECKPOINT

Depois do M0: continue autonomamente em tarefas seguras.

Não fique pedindo confirmação para:
- documentação
- source
- unit tests
- fixtures
- frontend source
- backend source
- modeling
- static analysis.

Pare somente em HARD STOP real.

## 199. REGRA ANTI-ALUCINAÇÃO

Não inventar:
- firewall owner
- paths
- services
- commands
- VPN implementation
- network topology
- RFC requirement
- nft syntax
- kernel behavior.

Quando desconhecido: UNKNOWN ou NOT DETERMINED. Pesquisar documentação oficial quando necessário.

## 200. REGRA DE IMPLEMENTAÇÃO

Quando houver dúvida entre uma solução elegante e uma solução que preserva a produção, escolher: PRESERVAR A PRODUÇÃO.

Quando houver dúvida entre mais features e menor blast radius, escolher: MENOR BLAST RADIUS.

Quando houver dúvida entre alterar o firewall real e simular no LAB, escolher: SIMULAR NO LAB.

## 201. OBJETIVO FINAL

O FIREWALL CONTROL NÃO será apenas: "uma interface para nftables".

Ele será um appliance-management system composto por:
- CONTROL PLANE
- PRIVILEGED OPERATIONS
- FIREWALL DATA PLANE
- NETWORK INTELLIGENCE
- LOCAL PROTECTION
- OBSERVABILITY
- HISTORY
- IAM
- AUDIT
- FORENSICS
- TRANSACTIONAL CONFIGURATION
- RFC/STANDARDS VALIDATION.

Tudo isso deve existir sem transformar o próprio control plane em dependência do forwarding.

## 202. REGRA FINAL ABSOLUTA

Se o FIREWALL CONTROL inteiro:
- crashar
- parar
- for desinstalado
- perder banco
- perder analytics
- perder frontend
- perder collector,

o firewall que já estava funcionando deve continuar funcionando exatamente como antes.

**O PRODUTO GERENCIA O FIREWALL. O FIREWALL NÃO DEPENDE DO PRODUTO PARA CONTINUAR ENCAMINHANDO TRÁFEGO.**

COMECE AGORA PELO: M0 — DISCOVERY FORENSE READ-ONLY. E NÃO EXECUTE QUALQUER MUTAÇÃO NO DATAPLANE DE PRODUÇÃO.

# PARTE II — NETWORK ORCHESTRATION & SD-WAN PLANE

Extensão Canônica — Networking / Multi-WAN / SD-WAN / Interface Orchestration. Faz parte do Prompt Mestre; nada do v4 foi removido. Numeração: §(202+N) da extensão original.

A finalidade é permitir que o FIREWALL CONTROL deixe de ser apenas um gerenciador de firewall e passe a operar também como appliance de rede enterprise, com experiência semelhante à categoria MikroTik / FortiGate / Sophos, porém com arquitetura própria e UX simplificada.

O princípio permanece: **PRODUCTION FIREWALL = READ ONLY** até adoption gate explícito.

## 203. OBJETIVO DE PRODUTO

O usuário deve conseguir operar múltiplas interfaces de rede com poucos cliques.

Exemplo de uso: **+ Adicionar Link de Internet**. Selecionar:
- Interface física: enp1s0
- Tipo: WAN / Internet
- Modo: DHCP, Static, PPPoE, IPv6, Dual Stack
- Endereço: 200.x.x.x/30
- Gateway: 200.x.x.x
- Bloco adicional: 200.x.x.x/29
- MTU: 1500
- Bandwidth contratada: 1000 Mbps down / 500 Mbps up
- Provider: ISP A

Depois: SALVAR → VALIDAR → SIMULAR → FUTURE APPLY.

O operador não deve precisar conhecer:
- ip rule
- routing tables
- nexthop groups
- fwmark
- connmark
- route metrics
- ECMP hash internals.

## 204. ESCALABILIDADE DE INTERFACES

O modelo de dados NÃO deve possuir limite artificial baixo de interfaces. Suportar conceitualmente: 1, 10, 100, 1000+ interfaces.

Entretanto: não prometer que um único appliance físico suportará 1000 interfaces com performance útil sem hardware correspondente.

- Escalabilidade lógica: YES.
- Capacidade física: depende de hardware/kernel/NICs.

## 205. TIPOS DE INTERFACE

Modelar:
- PHYSICAL
- VLAN
- BOND
- BRIDGE
- LOOPBACK
- VPN
- TUNNEL
- VRF
- PPPoE
- DHCP WAN
- STATIC WAN
- LAN
- DMZ
- MGMT
- TRANSIT
- CUSTOM.

## 206. INTERFACE WIZARD

Criar UI: Rede → Interfaces → + Adicionar Interface. Fluxo de poucos cliques.

Passos:
1. selecionar interface;
2. escolher função;
3. endereço;
4. gateway;
5. MTU;
6. VLAN se aplicável;
7. zone;
8. link role;
9. bandwidth;
10. review.

## 207. WAN LINK OBJECT

Cada link WAN deve ser um objeto canônico. Campos:
- id
- name
- interface
- provider
- description
- IPv4 mode
- IPv4 address/prefix
- IPv4 gateway
- IPv6 mode
- IPv6 addresses
- IPv6 gateway
- delegated prefix quando aplicável
- MTU
- MSS policy
- link speed
- contracted download
- contracted upload
- cost
- priority
- weight
- health profile
- failover group
- load-balance group
- NAT policy
- DNS probes
- enabled.

## 208. BLOCOS IP DO PROVEDOR

Permitir configurar:
- primary interface subnet
- additional routed blocks
- public IP pools
- secondary addresses
- provider delegated prefixes
- IPv6 prefixes.

Exemplo: Transit 200.10.10.0/30; Public block 200.20.20.0/28.

O produto deve entender que: gateway transit ≠ public routed subnet. Não exigir colocar gateway dentro de todos os blocos públicos.

## 209. LAN / DISTRIBUTION INTERFACE

Wizard: + Adicionar Rede Interna. Campos:
- interface
- VLAN ID
- zone
- IPv4 CIDR
- IPv6 prefix
- gateway IP
- MTU
- DHCP mode
- RA mode
- DNS mode
- description.

## 210. VLAN MANAGEMENT

Criar módulo visual de VLAN. Permitir:
- VLAN ID
- parent interface
- name
- zone
- MTU
- IPv4
- IPv6.

Validar:
- VLAN ID range
- duplicate VLAN
- MTU compatibility
- parent interface.

## 211. VLAN TRUNK

Suportar modelo de trunk.
- Interface: enp5s0
- Allowed VLANs: 10, 20, 30, 100-120
- Native/untagged: opcional conforme design.

Não aplicar sem adoption gate.

## 212. MTU MANAGEMENT

MTU é first-class. Detectar:
- physical MTU
- VLAN overhead
- PPPoE overhead
- VPN/tunnel overhead.

Alertar: `POTENTIAL_MTU_BLACKHOLE` quando configuração puder quebrar PMTUD.

Integrar RFC 1191 / RFC 8201 / RFC 8899 quando aplicável.

## 213. MSS CLAMPING

Suportar modelagem de MSS adjustment somente quando necessário. Não habilitar automaticamente sem justificativa.

UI deve mostrar: Auto, Disabled, Custom.

## 214. LINK GROUPS

Criar grupos:
- FAILOVER
- LOAD_BALANCE
- SDWAN.

Exemplo: WAN-GROUP-PRIMARY, links: ISP-A, ISP-B, STARLINK, 4G-BACKUP.

## 215. FAILOVER

Implementar engine de failover. Estado dos links:
- UP
- DEGRADED
- DOWN
- RECOVERING
- QUARANTINED.

A troca não pode depender apenas de: carrier/link-state. Precisa testar reachability real.

## 216. HEALTH CHECK ENGINE

Cada WAN terá múltiplos probes. Nunca depender de um único IP. Tipos:
- ICMP
- TCP_CONNECT
- DNS_QUERY
- HTTPS_HEAD/GET mínimo
- UDP probe quando apropriado
- BFD somente quando peer suportar.

## 217. MULTI-TARGET HEALTH

Criar probe sets. Exemplo CORE_INTERNET:
- Google DNS
- Cloudflare DNS
- Quad9
- configured provider gateway
- configured external HTTPS endpoint.

O link não fica DOWN porque um único destino caiu. Usar quorum. Exemplo (5 probes):
- 4/5 OK: UP
- 3/5: DEGRADED
- <=2/5: DOWN

Configurável.

## 218. GOOGLE DNS / PUBLIC DNS PROBES

Google Public DNS: 8.8.8.8, 8.8.4.4. IPv6: 2001:4860:4860::8888, 2001:4860:4860::8844.

Não usar somente Google. Ter diversidade de ASNs/providers.

## 219. APPLICATION QUALITY PROFILES

Criar perfis opcionais de qualidade para aplicações. Exemplos:
- Google Meet
- Microsoft Teams
- Zoom
- WhatsApp / Meta
- DNS
- generic HTTPS
- generic UDP/QUIC
- VoIP.

Objetivo: não somente responder "Internet UP", mas "Qual link está melhor para esta classe de aplicação?".

## 220. NÃO HARDCODAR ENDPOINTS DE SAAS

Endpoints de Teams, Zoom, Google Meet, WhatsApp podem mudar. Portanto: NÃO codificar listas estáticas antigas no source.

Criar: Service Probe Catalog. Cada catalog item:
- provider
- service
- source
- last_updated
- FQDNs
- IP ranges
- ports
- protocol
- probe type
- verification status.

## 221. FONTES DOS ENDPOINTS

Preferir:
- documentação oficial do fornecedor
- endpoint APIs oficiais
- public service documents.

Se não houver endpoint estável apropriado: não inventar. Marcar: `NOT_PROBEABLE_DIRECTLY`.

## 222. PROBES NÃO DEVEM ABUSAR SERVIÇOS

Não fazer:
- login
- chamada real
- mensagem
- reunião
- API autenticada
- ou tráfego pesado

para medir qualidade. Usar somente:
- DNS resolution
- TCP handshake
- TLS handshake
- HTTPS HEAD/minimal GET quando apropriado
- QUIC handshake quando tecnicamente seguro
- STUN quando oficialmente suportado.

Rate limitado.

## 223. QUALITY METRICS

Por link medir:
- availability
- latency
- packet loss
- jitter
- DNS resolution latency
- TCP connect latency
- TLS handshake latency
- HTTP response latency
- route stability
- gateway reachability
- packet retransmission indicators
- throughput estimate quando permitido.

## 224. JITTER / LOSS

Métricas devem seguir metodologia consistente. Referenciar quando aplicável:
- RFC 3393 para delay variation
- IPPM standards atuais aplicáveis para loss/delay.

Não inventar uma métrica chamada jitter sem definir fórmula.

## 225. LINK QUALITY SCORE

Criar score normalizado: 0–100. Componentes configuráveis. Exemplo:
- availability 35%
- latency 20%
- loss 20%
- jitter 15%
- application probes 10%.

Não fixar esses pesos como universais. Permitir profiles.

## 226. LINK RANKING

Frontend deve ordenar links por: QUALITY SCORE, não somente latência. Exemplo:

1. ISP-A 97
2. ISP-B 92
3. STARLINK 81
4. LTE 63

Mostrar também:
- latency
- jitter
- loss
- availability
- throughput
- cost
- status.

## 227. HYSTERESIS

Evitar flapping. Configurar:
- failure threshold
- success threshold
- hold-down
- recovery delay
- minimum stable time.

Um probe perdido não troca rota imediatamente.

## 228. EWMA / MOVING WINDOW

Usar janelas móveis para qualidade. Não tomar decisão com amostra única. Manter:
- short window
- medium window
- long window.

## 229. FAILOVER POLICY

Exemplo:
- Primary: ISP-A
- Secondary: ISP-B
- Tertiary: Starlink
- Emergency: LTE.

Mas permitir: quality-based automatic ordering.

## 230. QUALITY-BASED FAILOVER

Modo: STATIC_PRIORITY ou DYNAMIC_QUALITY.
- STATIC: ordem configurada.
- DYNAMIC: engine ranqueia links.

## 231. LOAD BALANCE

Suportar:
- WEIGHTED_PER_FLOW
- ECMP
- POLICY_BASED
- APPLICATION_AWARE.

Não fazer packet-by-packet balance por default. Preservar ordem de pacotes e sessões.

## 232. FLOW STICKINESS

Toda sessão deve permanecer no WAN selecionado, salvo falha real que impossibilite continuar.

Usar conceitos como:
- conntrack mark
- fwmark
- policy routing
- routing table
- nexthop selection.

Preservar:
- return-path symmetry
- NAT consistency.

## 233. NÃO QUEBRAR SESSÃO POR REBALANCE

Se qualidade mudar: NOVAS sessões podem migrar para melhor link. Sessões existentes continuam no mesmo link enquanto ele estiver funcional.

Não trocar uma sessão TCP ativa apenas porque outro link ficou 5 ms melhor.

## 234. FAILOVER DE SESSÃO

Quando WAN cai: sessões NAT tradicionais podem morrer. Não prometer seamless session migration quando tecnicamente impossível.

Frontend deve distinguir: LINK FAILOVER de SESSION PRESERVATION.

## 235. TRUE BANDWIDTH AGGREGATION

Não chamar ECMP de "agregação de banda de um fluxo".

Explicar: ECMP/load balance distribui múltiplos fluxos. Para somar múltiplos links em um único fluxo: é necessária tecnologia adicional.

Possíveis futuros:
- MPTCP
- SD-WAN tunnel bonding
- overlay aggregation
- remote aggregation endpoint.

Criar feature separada: `WAN_BONDING_OVERLAY`. Não habilitar na v1 sem arquitetura específica.

## 236. LINUX MULTIPATH

Quando aplicável usar recursos Linux de multipath. Kernel pode selecionar nexthop com hashing de: L3, L4 ou custom fields.

Não alterar sysctls automaticamente. Toda futura alteração passa por adoption gate.

## 237. WEIGHTED LINKS

Cada WAN possui:
- configured_weight
- dynamic_quality_weight
- effective_weight.

Exemplo:
- ISP-A 1 Gbps → weight 10
- ISP-B 500 Mbps → weight 5
- LTE 100 Mbps → weight 1.

Mas quality score pode reduzir peso.

## 238. EFFECTIVE WEIGHT

Modelo conceitual:

`effective_weight = capacity_weight × quality_factor × policy_factor`

Não deixar valor negativo. Normalizar.

## 239. CAPACITY AWARENESS

Usuário informa: download Mbps, upload Mbps.

Engine utiliza isso para:
- weight
- congestion calculation
- capacity percentage.

Não tratar 100 Mbps e 1 Gbps igualmente apenas porque latency é igual.

## 240. COST AWARENESS

Permitir:
- metered link
- unmetered
- cost index.

Exemplo: Fiber cost 1; Starlink cost 2; LTE cost 10.

Policies podem preferir custo menor.

## 241. LINK TYPE

Tipos:
- FIBER
- ETHERNET_TRANSIT
- PPPoE
- CABLE
- DSL
- STARLINK
- LTE
- 5G
- RADIO
- SATELLITE
- OTHER.

Apenas metadata. Não inferir automaticamente política agressiva pelo tipo.

## 242. SD-WAN POLICY

Criar policies por:
- source network
- destination
- service
- application profile
- user/group quando aplicável
- zone
- schedule.

Ação:
- prefer best quality
- prefer lowest latency
- prefer lowest loss
- prefer lowest jitter
- prefer cheapest
- specific WAN
- WAN group.

## 243. APPLICATION-AWARE STEERING

Exemplo:
- Teams / Zoom / Meet: prefer LOW_LATENCY_LOW_JITTER.
- Backups: prefer CHEAPEST_AVAILABLE.
- Software updates: prefer HIGH_BANDWIDTH.
- ERP: prefer MOST_STABLE.
- DNS: prefer LOW_LATENCY_STABLE.

## 244. CLASSIFICATION LIMITATIONS

Não inventar application identification. Pode usar:
- destination IP ranges oficiais
- FQDN datasets oficiais
- DNS metadata
- ports/protocols
- SNI quando legitimamente disponível
- QUIC metadata limitada.

Com TLS/ECH/QUIC: a visibilidade pode ser parcial. Mostrar: `CLASSIFICATION_CONFIDENCE`.

## 245. QUALITY SERVICE CATALOG

Criar: Network Quality Profiles. Perfis:
- REALTIME_VIDEO
- VOICE
- COLLABORATION
- WEB
- DNS
- BULK_TRANSFER
- CRITICAL_BUSINESS
- BACKGROUND.

Cada perfil define:
- max acceptable latency
- max loss
- max jitter
- minimum availability
- steering policy.

## 246. LINK QUALITY UI

Página: Rede → Links de Internet. Mostrar cards. Exemplo:

- ISP A — UP — Quality 97 — 12 ms — 0.1% loss — 1.8 ms jitter — 842 Mbps available
- ISP B — UP — Quality 91 — 23 ms — 0.2% loss — 3 ms jitter
- Starlink — DEGRADED — Quality 72 — 48 ms — 1.2% loss — 8 ms jitter.

## 247. "ADICIONAR LINK"

UX: + Adicionar Link.
- Step 1: Escolher interface.
- Step 2: DHCP / Static / PPPoE.
- Step 3: IP / Gateway.
- Step 4: Provider / bandwidth.
- Step 5: MTU.
- Step 6: health profile.
- Step 7: Failover/load balance group.
- Step 8: review.

Poucos cliques.

## 248. AUTO DISCOVERY

O produto pode preencher automaticamente:
- interface MAC
- link speed
- current addresses
- current routes
- current MTU
- carrier status.

Mas não deve aplicar nada automaticamente.

## 249. "ADICIONAR VLAN"

UX: + VLAN
- Parent: enp5s0
- VLAN: 110
- Name: Financeiro
- CIDR: 10.110.0.1/24
- MTU: 1500
- Zone: LAN
- DHCP: optional.

## 250. MULTIPLE VLANS

Permitir muitas VLANs por interface. Não hardcode 10/20/30.

Validar:
- duplicate VLAN ID on parent
- overlapping subnets
- gateway conflict
- MTU mismatch.

## 251. BONDING

Suportar modelagem de Linux bonding. Modes quando aplicáveis:
- active-backup
- 802.3ad
- balance-xor
- outros suportados pelo kernel.

Não confundir: LACP link aggregation com multi-ISP SD-WAN.

## 252. LACP

Se implementar: usar IEEE 802.3ad / 802.1AX applicable guidance.

Não chamar isso de Internet multi-WAN load balancing. LACP requer peer/switch compatível.

## 253. BRIDGING

Suportar modelagem de bridge. Mas em produção: não criar automaticamente.

Atenção a:
- STP
- VLAN filtering
- br_netfilter.

## 254. DHCP SERVER

Futuro módulo intuitivo: LAN → DHCP.
- Range
- Gateway
- DNS
- Lease
- Reservations.

Respeitar RFC 2131/2132. Não ativar se outro DHCP server existir sem conflict check.

## 255. DHCP CONFLICT DETECTION

Antes de ativar: detectar DHCP já existente. Se detectado: BLOCK APPLY até confirmação explícita.

## 256. IPV6 LAN

Suportar:
- SLAAC
- RA
- DHCPv6
- static.

Não obrigar DHCPv6. Integrar: RFC 4861, 4862, 8106, 9915.

## 257. SOURCE-BASED ROUTING

Multi-WAN precisa preservar source prefix/provider. Criar policy routing quando futuramente autorizado. Especialmente para:
- provider-assigned source ranges
- anti-spoofing
- BCP38.

## 258. IPV6 MULTI-HOMING

Considerar: RFC 8028 em cenários de múltiplos prefixes/providers.

Não criar roteamento IPv6 ingênuo que escolha ISP incompatível com source prefix.

## 259. IPv6 ROUTER PREFERENCE

Considerar RFC 4191 quando relevante. Não aplicar automaticamente RAs sem modelagem.

## 260. ROUTING TABLE MODEL

Cada WAN pode ter routing table lógica própria. Exemplo: wan_isp_a, wan_isp_b, wan_starlink.

O usuário não vê IDs Linux como interface primária. Backend resolve.

## 261. POLICY ROUTING MODEL

Modelo canônico:
- selector
- priority
- table
- source
- destination
- mark
- interface.

Detectar conflitos.

## 262. ROUTE SIMULATOR

Antes de apply perguntar: src, dst, protocol, port.

Responder:
- selected WAN
- routing table
- nexthop
- NAT
- policy
- quality score
- reason.

## 263. "POR QUE USOU ESTE LINK?"

Criar explicador. Exemplo:

- Session: 10.10.1.55 → Teams
- Selected WAN: ISP-B
- Reason: lower jitter
- ISP-A: 15 ms / 14 ms jitter
- ISP-B: 24 ms / 2 ms jitter
- Policy: REALTIME_VIDEO.

Isso deve ser um diferencial do produto.

## 264. WAN HEALTH HISTORY

Persistir:
- up/down
- latency
- loss
- jitter
- quality score
- route changes
- failovers
- recovery.

Permitir gráficos: 1h, 24h, 7d, 30d.

## 265. FAILOVER EVENTS

Registrar:
- old WAN
- new WAN
- timestamp
- reason
- probe state
- quality delta
- affected policy
- operator/manual override.

## 266. MANUAL OVERRIDE

Usuário pode:
- force WAN
- disable link
- maintenance mode.

UI: MANUAL OVERRIDE ACTIVE. Audit obrigatório.

## 267. LINK MAINTENANCE

Modo: MAINTENANCE. Não considerar como outage. Retirar de novas sessões.

## 268. DRAIN MODE

Antes de remover WAN: DRAIN. Parar novas sessões. Aguardar sessões existentes conforme timeout. Depois retirar. Quando tecnicamente possível.

## 269. BLACKHOLE PROTECTION

Detectar caso: gateway responde mas Internet não funciona.

Por isso probes devem atravessar: gateway + external targets.

## 270. DNS-ONLY FAILURE

Detectar: IP connectivity OK, DNS FAIL. Não marcar link inteiro DOWN imediatamente. Classificar: `DNS_DEGRADED`.

## 271. SERVICE-SPECIFIC FAILURE

Exemplo: generic Internet OK, Teams probes degraded.

Status: `LINK_UP` + `SERVICE_QUALITY_DEGRADED`.

Steering pode preferir outro link apenas para essa classe.

## 272. QUORUM

Service health não depende de endpoint único. Implementar: probe quorum. Configurable.

## 273. PROBE RATE LIMIT

Probes não podem gerar tráfego significativo. Cada profile:
- interval
- timeout
- retries
- jittered scheduling.

Evitar sincronizar milhares de probes no mesmo instante.

## 274. SCALE TO MANY WANS

Não criar um process por interface. Utilizar scheduler eficiente. Batch where possible. Bounded concurrency.

Exemplo: 1000 interfaces × 5 probes não significa 5000 threads.

## 275. PROBE SCHEDULER

Usar: async event loop ou scheduler equivalente. Bounded workers. Backpressure.

## 276. PROBE ISOLATION

Cada probe deve sair pela WAN específica sendo testada. Usar futuramente:
- bind source address/interface
- routing table
- SO_BINDTODEVICE quando apropriado
- network namespace dedicated only if architecture warrants.

Não testar todos os links pela default route.

## 277. HEALTH PROBE SOURCE

Toda medição deve registrar:
- interface
- source IP
- route table
- target
- probe type.

Sem isso: resultado não é confiável.

## 278. PASSIVE QUALITY

Combinar probes ativos com sinais passivos:
- retransmissions
- conntrack failures
- interface drops
- queue drops
- RTT estimado quando disponível
- TCP resets
- ICMP errors.

## 279. ACTIVE + PASSIVE SCORE

Score pode combinar: ACTIVE_PROBE_SCORE + PASSIVE_OBSERVATION_SCORE. Mostrar separadamente.

## 280. NO MAGIC AI ROUTING

Decisões precisam ser explicáveis. Não escrever: "AI escolheu ISP-B". Escrever: ISP-B selected because:
- lower loss
- lower jitter
- policy priority
- sufficient capacity.

## 281. ROUTE DECISION AUDIT

Cada decisão dinâmica:
- policy
- candidate links
- metrics
- winner
- reason.

Não precisa registrar cada packet. Registrar decisions/events.

## 282. CONNECTION-AWARE STEERING

Load balance por flow/session. Não packet spray. Preservar: 5-tuple affinity quando aplicável.

## 283. NAT SYMMETRY

Multi-WAN NAT precisa garantir: outbound WAN corresponde à source NAT correta e reply retorna ao mesmo state. Detectar asymmetric behavior.

## 284. RP_FILTER

Não alterar rp_filter automaticamente. Multi-WAN pode ser incompatível com strict mode em certos designs.

Somente: detect, warn, simulate.

## 285. ECMP

Quando future adoption permitir: utilizar recursos do kernel Linux apropriados. Não inventar multipath engine no userspace. Usar kernel routing.

## 286. NEXTHOP HEALTH

Não depender apenas do kernel neighbor state. SD-WAN health engine fornece decisão de elegibilidade.

Nexthop DOWN: remover do candidate set de novas flows.

## 287. BFD

Se peer/provider suportar: BFD pode ser utilizado. RFC 5880. Não tentar BFD contra endpoints públicos arbitrários.

## 288. PROVIDER GATEWAY PROBE

Gateway probe é útil mas insuficiente. Gateway UP não significa Internet UP.

## 289. INTERNET PROBE

Usar múltiplos ASNs/destinos. Exemplo profile:
- Google DNS
- Cloudflare DNS
- Quad9
- HTTPS endpoint(s)
- user-defined endpoint.

Não depender de uma única empresa.

## 290. USER-DEFINED PROBES

Permitir:
- IP
- FQDN
- protocol
- port
- expected status
- timeout
- weight.

Validação estrita.

## 291. ENTERPRISE SERVICE PROFILES

Criar catálogo extensível. Exemplo:
- MICROSOFT_365
- GOOGLE_WORKSPACE
- ZOOM
- META
- CUSTOM.

Dados atualizáveis. Não hardcode permanentemente no frontend.

## 292. MICROSOFT ENDPOINT CATALOG

Se Microsoft 365/Teams integration for utilizada: preferir endpoint data oficial disponibilizada pela Microsoft. Cache local versionado. Refresh somente com integração externa autorizada.

## 293. GOOGLE SERVICE CATALOG

Para Google services: usar documentação oficial/FQDNs quando disponíveis. Google Public DNS pode ser probe neutro. Não assumir que Google DNS mede qualidade do Meet completamente.

## 294. ZOOM / META

Mesma regra: usar documentação oficial. Se não houver endpoint adequado a synthetic probe: não inventar.

## 295. NO FALSE PRECISION

Não dizer: "WhatsApp = 8 ms" se o probe mediu somente DNS/FQDN genérico.

Mostrar: Service Reachability Score e método usado.

## 296. QUALITY DASHBOARD

Página: SD-WAN / Qualidade dos Links. Tabela:
- Link
- Provider
- Status
- Quality
- Latency
- Jitter
- Loss
- Capacity
- Utilization
- Active Sessions
- Cost
- Current Rank.

## 297. GLOBAL QUALITY VIEW

Cards:
- BEST LINK NOW
- BEST REALTIME LINK
- BEST BULK LINK
- CHEAPEST HEALTHY LINK
- BACKUP STATUS.

## 298. FAILOVER TIMELINE

Mostrar, por exemplo:
- 08:31 ISP-A DOWN
- 08:31:03 probes quorum failed
- 08:31:05 new sessions → ISP-B
- 08:32 ISP-A recovering
- 08:34 stable
- 08:35 available again.

## 299. POLICY UX

Exemplo — Nova política SD-WAN:
- Origem: Financeiro
- Aplicação: Microsoft Teams
- Preferência: Melhor qualidade
- Critério: Jitter + perda
- Fallback: ISP-A → ISP-B → Starlink.

Tudo sem usuário escrever routes.

## 300. PLUG-AND-PLAY PRINCIPLE

O usuário informa: interface, IP, gateway, bandwidth, role.

O backend gera candidate config:
- routes
- tables
- marks
- nft sets
- NAT mapping
- health probes
- SD-WAN policy.

Mas: não aplica na produção enquanto adoption gate estiver fechado.

## 301. NETWORKING ADOPTION GATES

Adicionar gates:
- INTERFACE_MANAGEMENT
- VLAN_MANAGEMENT
- WAN_LINK_MANAGEMENT
- LAN_MANAGEMENT
- STATIC_ROUTING
- POLICY_ROUTING
- SDWAN_FAILOVER
- SDWAN_LOAD_BALANCE
- QOS
- BONDING
- BRIDGING
- DHCP_SERVER
- IPV6_RA_DHCPV6.

Cada um independente.

## 302. FIRST NETWORKING ADOPTION

Não liberar tudo junto. Sugestão de ordem futura:
1. INTERFACE_MANAGEMENT
2. VLAN_MANAGEMENT
3. WAN_LINK_MANAGEMENT
4. STATIC_ROUTING
5. SDWAN_FAILOVER
6. POLICY_ROUTING
7. SDWAN_LOAD_BALANCE
8. QOS
9. DHCP/LAN services.

Cada gate: LAB + simulation + rollback + owner authorization.

## 303. NO AUTO-APPLY DURING CURRENT DEVELOPMENT

Tudo acima inicialmente funciona como:
- MODEL
- DISCOVERY
- SIMULATION
- LAB.

Nenhum route/interface/VLAN real deve ser criado.

## 304. STANDARDS ADDITIONS

Adicionar à STANDARDS-MATRIX conforme aplicabilidade:
- RFC 8028 — IPv6 first-hop router selection in multi-prefix networks.
- RFC 4191 — Default Router Preferences.
- RFC 5880 — BFD.
- RFC 3393 — IP packet delay variation metric.
- Standards IPPM atuais aplicáveis a: loss, delay, jitter.

Verificar sempre atualizações/obsolescências no RFC Editor antes de implementar.

## 305. LINUX DOCUMENTATION

Para multipath e policy routing: seguir documentação oficial do kernel/iproute2. Não inventar:
- fib multipath params
- nexthop behavior
- hash fields
- sysctl names.

## 306. MANAGEMENT SAFETY

Toda futura alteração de WAN/routing deve preservar:
- GUI management path
- SSH path
- break-glass path
- DNS
- default gateway health.

Se candidate puder cortar gerenciamento: BLOCK APPLY.

## 307. COMMIT-CONFIRMED PARA NETWORKING

Mudanças de:
- interfaces
- routes
- WAN
- VLAN
- SD-WAN

devem obrigatoriamente usar: commit-confirmed. Se management verification falhar: rollback.

## 308. LAST-KNOWN-GOOD NETWORK CONFIG

Manter snapshot específico: `LKG_NETWORK`. Inclui:
- interface state
- addresses
- routes
- rules
- VLAN
- bond/bridge config
- relevant sysctls
- nft marks/rules managed by product.

## 309. NO BLIND NETPLAN WRITE

Descobrir primeiro quem gerencia networking:
- Netplan
- NetworkManager
- systemd-networkd
- ifupdown
- custom scripts.

Adapter específico. Não misturar managers.

## 310. NETWORK OWNERSHIP

Classificar:
- NETPLAN_NETWORKD
- NETPLAN_NETWORKMANAGER
- NETWORKMANAGER
- SYSTEMD_NETWORKD
- IFUPDOWN
- CUSTOM
- MULTIPLE_MANAGERS
- UNKNOWN.

Sem ownership claro: no write.

## 311. ROUTING OWNERSHIP

Detectar:
- kernel static
- Netplan
- NetworkManager
- FRR
- custom scripts
- DHCP
- PPPoE.

Não sobrescrever FRR routes via static host config.

## 312. CONFIG GENERATORS

Cada manager possui adapter. Exemplo:
- NetplanAdapter
- NetworkManagerAdapter
- SystemdNetworkdAdapter
- FrrAdapter.

Sem generic file overwrite.

## 313. UI — REDE

Adicionar navegação:

```
Rede
├── Visão Geral
├── Interfaces
├── Links de Internet
├── Redes Internas
├── VLANs
├── Bonding
├── Routing
├── Policy Routing
├── SD-WAN
├── Qualidade dos Links
└── Avançado
```

## 314. SD-WAN OVERVIEW

Mostrar topologia:

```
Internet
├── ISP-A
├── ISP-B
├── Starlink
└── LTE
        ↓
SD-WAN Engine
        ↓
Firewall
        ↓
LAN/VLANs.
```

React Flow pode representar.

## 315. NETWORK VALIDATION

Antes de futura apply:
- duplicate IP
- overlap
- gateway unreachable
- route collision
- table conflict
- mark conflict
- VLAN conflict
- MTU mismatch
- NAT mismatch
- asymmetric return risk
- management lockout.

## 316. EXTERNAL LAB QUALIFICATION

Para SD-WAN real: VM com múltiplas vNICs/WAN namespaces ou hosts simulados. Testar:
- WAN failure
- partial loss
- high latency
- high jitter
- DNS failure
- application probe failure
- gateway-only failure
- recovery
- flapping
- load balance.

## 317. FAILOVER ACCEPTANCE

Com WAN-A down:
- novas sessões migram dentro do threshold configurado.
- WAN-B continua.
- Management preservado.
- Sem route leak.
- Sem invalid NAT.

## 318. RECOVERY ACCEPTANCE

Quando WAN-A voltar: não mover imediatamente tudo. Aguardar:
- recovery threshold
- hold-down
- stable period.

Depois: voltar a torná-la elegível.

## 319. LOAD BALANCE ACCEPTANCE

Com múltiplos flows: distribution deve corresponder aproximadamente aos effective weights. Não exigir distribuição exata em pequena amostra.

## 320. APPLICATION STEERING ACCEPTANCE

Perfil realtime deve preferir link com melhor: loss/jitter/latency dentro de thresholds.

Perfil bulk pode preferir: capacity/cost.

## 321. OBSERVABILITY

Persistir agregados:
- wan_health_sample
- wan_quality_sample
- wan_failover_event
- wan_route_decision
- sdwan_policy_hit
- probe_result
- service_quality_sample.

Bounded retention.

## 322. DO NOT LOG EVERY DECISION PER PACKET

Não registrar cada pacote ou lookup de routing. Registrar:
- aggregates
- flow assignment
- state transitions
- incidents
- policy decisions importantes.

## 323. CIRCUIT BREAKER

Se probes/analytics sobrecarregarem host: reduzir probe frequency. Preservar:
- routing
- firewall
- critical monitoring.

## 324. SCALE TEST

No LAB externo simular: 100, 500, 1000 logical WAN/interface objects, para testar:
- UI
- DB
- scheduler
- API
- probe engine.

Não exige 1000 NICs físicas.

## 325. FINAL PRODUCT PRINCIPLE

O networking deve parecer: PLUG AND PLAY na UI, mas internamente ser:
- determinístico
- auditável
- transacional
- reversível
- standards-aware.

O usuário configura intenção. O software gera os detalhes técnicos.

## 326. REGRA ABSOLUTA

A inteligência do produto pode:
- propor
- calcular
- classificar
- ranquear
- simular
- gerar candidate configuration.

Ela NÃO pode: alterar rede de produção silenciosamente.

Toda mudança futura real passa por: CANDIDATE → VALIDATE → SIMULATE → REVIEW → APPLY → VERIFY → COMMIT-CONFIRMED.

## 327. RESULTADO

Atualizar o Prompt Mestre para: `FIREWALL_CONTROL_ENTERPRISE_PROMPT_v5.md`.

Adicionar o novo plano: NETWORK ORCHESTRATION & SD-WAN PLANE.

- Atualizar arquitetura canônica.
- Atualizar menus.
- Atualizar modelagem.
- Atualizar adoption gates.
- Atualizar STANDARDS-MATRIX.

Depois continuar apenas nas atividades permitidas pelo milestone atual.

PRODUCTION MUTATIONS: 0

## 328. ESTADO DE EXECUÇÃO

- Firewall de produção permanece **READ ONLY**.
- Estado global: **ADOPTION_NOT_AUTHORIZED**.
- Gates de networking — todos **NOT_AUTHORIZED**: INTERFACE_MANAGEMENT, VLAN_MANAGEMENT, WAN_LINK_MANAGEMENT, LAN_MANAGEMENT, STATIC_ROUTING, POLICY_ROUTING, SDWAN_FAILOVER, SDWAN_LOAD_BALANCE, QOS, BONDING, BRIDGING, DHCP_SERVER, IPV6_RA_DHCPV6.
- Probes ativos para terceiros (DNS públicos, endpoints HTTPS, catálogos de SaaS) são **HARD STOP** (v4 §10 — "qualquer tráfego de teste para terceiro") até autorização do owner; até lá, o health engine opera somente em modelo/simulação/LAB.
- Botões Apply permanecem desabilitados enquanto ADOPTION_NOT_AUTHORIZED; simulação continua disponível.

# PARTE III — UX / UI / GUI / REACT — FRONTEND ENTERPRISE RICO, INTERATIVO E OPERACIONAL

> Complemento canônico de UX/UI/GUI/React. Complementa as Partes I e II (v5). Não remove nem enfraquece nenhuma regra de:
> segurança; READ ONLY; ADOPTION_NOT_AUTHORIZED; candidate configuration; commit-confirmed; rollback; preservação do firewall;
> management lockout protection.
>
> O frontend deve ser extremamente rico visualmente e interativo. NÃO economizar em: React; componentes; animações; transições;
> drag-and-drop; visualização de topologia; feedback; microinterações; dashboards; gráficos; UX.
>
> Porém: **NENHUMA ANIMAÇÃO PODE ESCONDER ESTADO REAL.** A interface deve representar fielmente o backend e o kernel.

## 329. OBJETIVO DE UX

O objetivo é que um administrador consiga operar um firewall/router/SD-WAN avançado sem precisar conhecer diretamente: nftables; iptables; ip rule; routing table IDs; fwmark; connmark; TC class IDs; HTB syntax; BPF map IDs; Netplan YAML; FRR CLI; Linux bridge internals.

O usuário trabalha com: **INTENÇÃO**.

Exemplo: "+ Adicionar Link" — e o produto transforma isso em candidate configuration tecnicamente correta.

## 330. PRINCÍPIO

**COMPLEXIDADE NO BACKEND — SIMPLICIDADE NO FRONTEND.**

A interface deve parecer simples. O mecanismo por trás pode ser complexo. Nunca simplificar removendo informação crítica.

Usar progressive disclosure: SIMPLES → DETALHADO → AVANÇADO.

## 331. STACK FRONTEND

Preferência: React; TypeScript; Vite.

Usar bibliotecas maduras quando justificadas. Arquitetura preparada para: React Router; TanStack Query; React Hook Form; Zod; React Flow; dnd-kit; Framer Motion / Motion; biblioteca de gráficos enterprise apropriada.

Não fixar versão sem consultar pacote/documentação atual.

## 332. FRONTEND NÃO ACESSA HOST DIRETAMENTE

Fluxo: React → API → services → candidate engine → broker quando futuramente autorizado.

Nunca: browser → shell; browser → nftables; browser → systemctl.

## 333. DESIGN SYSTEM

Criar design system próprio. Componentes: Button; IconButton; Input; Select; MultiSelect; Combobox; Autocomplete; Switch; Checkbox; Radio; Slider; Range; Badge; StatusBadge; Card; MetricCard; DataTable; TreeView; Tabs; Drawer; Modal; Popover; Tooltip; Toast; CommandPalette; Breadcrumb; Stepper; Timeline; DiffViewer; CodeViewer; TopologyNode; InterfaceCard; WanCard; PolicyCard; IncidentCard.

## 334. TOKENS VISUAIS

Criar tokens: spacing; radius; shadow; font-size; font-weight; z-index; transition duration; elevation; status colors; semantic colors.

Nunca espalhar valores hardcoded por componentes.

## 335. TEMA

Suportar: LIGHT; DARK; SYSTEM.

Tema escuro deve ser realmente projetado. Não apenas inverter cores.

## 336. STATUS COLORS

Sem depender exclusivamente de cor. Exemplo:

- HEALTHY — ✓ verde + texto
- DEGRADED — ! amarelo + texto
- CRITICAL — × vermelho + texto
- OBSERVED — ◉ azul/cinza
- CANDIDATE — ● roxo
- APPLYING — spinner + texto.

Acessibilidade obrigatória.

## 337. LAYOUT

Desktop-first. Sidebar recolhível. Top bar. Content workspace. Context panel opcional. Exemplo:

```
┌──────────────────────────────────────────────┐
│ Firewall Control | NODE01 | HEALTH | USER    │
├──────────────┬───────────────────────────────┤
│ Sidebar      │                               │
│              │         Workspace             │
│ Overview     │                               │
│ Network      │                               │
│ Firewall     │                               │
│ SD-WAN       │                               │
│ VPN          │                               │
│ Security     │                               │
│ Analytics    │                               │
│ Users        │                               │
└──────────────┴───────────────────────────────┘
```

## 338. SIDEBAR

Menu: Visão Geral; Rede; Firewall; NAT; SD-WAN; VPN; Proteção; QoS; Inteligência; Sessões; Geo; ASN; Incidentes; Logs; Forense; Usuários; Auditoria; Sistema.

Submenus animados.

## 339. COMMAND PALETTE

Adicionar: Ctrl+K — busca global. Exemplos: "Adicionar link"; "Criar VLAN"; "Ver ISP A"; "Buscar IP 10.0.0.55"; "Mostrar regra 124"; "Simular tráfego"; "Ver sessões"; "Diagnóstico".

## 340. ANIMAÇÕES

Usar animações amplamente. Mas com propósito. Exemplos: page transitions; accordion transitions; card expand/collapse; drawer transitions; modal entrance; table row insertion/removal; drag feedback; network path animation; traffic pulse; health state transition; policy apply timeline; topology edges.

## 341. MICROINTERAÇÕES

Toda ação responde imediatamente: Hover; Press; Focus; Loading; Success; Warning; Error; Disabled reason; Undo quando apropriado.

## 342. REDUCED MOTION

Respeitar: prefers-reduced-motion. Usuário pode desativar animações. Nenhuma funcionalidade pode depender de animação.

## 343. DRAG AND DROP

Usar drag-and-drop para: firewall rule order; NAT rule order; SD-WAN priority; link priority; QoS classes; dashboard widgets; topology organization; VLAN grouping; policy groups.

## 344. RULE REORDERING

Firewall Rules: drag rule 35 ↓ drop before rule 12. Isso cria: CANDIDATE ORDER CHANGE. Não aplica diretamente.

Mostrar:

```
Old:        New:
12          35
...         12
35          ...
```

## 345. DRAG SAFETY

Drag-and-drop nunca deve: alterar kernel imediatamente. Somente: update candidate. Depois: Review → Simulate → Apply.

## 346. BOTÃO +

Usar padrão claro: "+ Adicionar" em todas as áreas. Exemplos: + Link de Internet; + Interface; + VLAN; + Rede Interna; + Objeto; + Serviço; + Regra; + NAT; + Rota; + Política SD-WAN; + VPN; + Usuário; + Webhook.

## 347. WIZARDS

Operações complexas usam wizard. Exemplo — + Adicionar Link: 1 Interface; 2 Endereçamento; 3 Provedor; 4 MTU; 5 Qualidade; 6 SD-WAN; 7 Segurança; 8 Revisão. Stepper animado.

## 348. FORMULÁRIOS INTELIGENTES

Formulários reagem ao contexto. Exemplo:

- Modo DHCP: não mostrar gateway manual.
- Modo Static: mostrar CIDR e Gateway.
- Modo PPPoE: mostrar credenciais apropriadas.

## 349. INLINE VALIDATION

Validar imediatamente: IP; CIDR; gateway; VLAN; MTU; port; ASN; prefix overlaps; duplicate names. Sem esperar Apply.

## 350. CONFLICT DETECTION VISUAL

Exemplo:

```
10.10.10.0/24
⚠ Sobreposição detectada com:
LAN-FINANCEIRO
10.10.10.0/25.
```

Mostrar origem do conflito.

## 351. NETWORK TOPOLOGY CANVAS

Criar tela rica usando: React Flow. Mostrar: Internet; Providers; WANs; Firewall; Zones; VLANs; VPN; LANs; Services.

## 352. NODES INTERATIVOS

Clicar em ISP-A abre side panel: Status; Quality; IP; Gateway; Sessions; Traffic; Latency; Jitter; Loss; Policies.

## 353. EDGES ANIMADOS

Links podem ter animação de tráfego. Espessura: BPS. Pulse: PPS. Cor semântica: health/threat.

Não renderizar milhares de animações sem virtualização/degradação.

## 354. AUTO LAYOUT

Topologia pode reorganizar automaticamente. Permitir: auto layout; manual position; save layout. Layout visual não altera rede.

## 355. INTERFACE PAGE

Cards para interfaces. Cada card: name; type; zone; link; IP; MTU; RX; TX; errors; drops; health.

## 356. WAN CARDS

Exemplo:

```
ISP A
────────────
UP
Quality 97

12 ms latency
1.2 ms jitter
0.1% loss

842 Mbps RX
312 Mbps TX

Rank #1

[Detalhes]
```

## 357. LINK QUALITY ANIMATION

Quando ranking mudar (ISP B #2 → #1): animar movimento visual. Não redesenhar rota real somente porque animação mudou.

## 358. SD-WAN DASHBOARD

Mostrar: BEST OVERALL; BEST REALTIME; BEST BULK; CHEAPEST HEALTHY; BACKUP READY.

## 359. REALTIME CHARTS

Gráficos: PPS; BPS; connections; latency; loss; jitter; quality score; CPU; RAM; conntrack. Atualização bounded.

## 360. NÃO SOBRECARREGAR API

Live dashboards: aggregated endpoint ou SSE/WebSocket bounded. Não: polling 20 endpoints a cada segundo.

## 361. DOWN-SAMPLING

Frontend não precisa receber cada packet. Backend entrega rollups: 1s; 5s; 1m.

## 362. TABLE VIRTUALIZATION

Tabelas grandes: virtualizadas. Aplicável: sessions; flows; logs; rules; audit. Não renderizar 100k rows no DOM.

## 363. SESSION TABLE

Filtros dinâmicos: Source; Destination; Protocol; Port; State; Policy; WAN; NAT; User.

## 364. SESSION DRAWER

Clicar sessão abre drawer. Mostrar: original tuple; translated tuple; route; WAN; policy; NAT; QoS; bytes; packets; age.

## 365. RULE BUILDER

Regra firewall deve ser visual. Exemplo:

```
FROM          [ LAN ▼ ]
SOURCE        [ Financeiro ▼ ]
TO            [ Internet ▼ ]
DESTINATION   [ Any ]
SERVICE       [ HTTPS ]
ACTION        [ Allow ]
```

## 366. OBJECT PICKER

Busca inteligente. Digitar "finance" sugere: Financeiro-LAN; Financeiro-Printers; Financeiro-Servers.

## 367. CREATE INLINE

Se objeto não existir: [ + Criar objeto ] sem sair da rule editor.

## 368. POLICY CARDS

Modo opcional visual, para usuários menos técnicos:

```
LAN Financeiro
   ↓ HTTPS
Internet
   ✓ ALLOW.
```

## 369. ADVANCED MODE

Modo técnico pode mostrar: CIDR; policy IDs; chain; hook; priority; mark; route table.

## 370. FIREWALL RULE HITS

Mostrar: packets; bytes; last hit; first hit; hit trend.

## 371. UNUSED RULE

Badge: UNUSED 30 DAYS. Não remover automaticamente.

## 372. SHADOWED RULE

Badge: SHADOWED. Clicar: "Regra 41 nunca é alcançada porque regra 20 corresponde primeiro."

## 373. POLICY SIMULATOR UI

Tela: Simular Tráfego. Campos — Source: 10.0.0.25; Destination: 8.8.8.8; Protocol: UDP; Port: 53.

## 374. SIMULATION ANIMATION

Animar packet path: Source ↓ Zone ↓ Firewall ↓ NAT ↓ Route ↓ WAN. Highlight passo atual.

## 375. EXPLAIN RESULT

Resultado:

```
ALLOWED
Matched policy: Internet-DNS
NAT: MASQUERADE ISP-A
Route: ISP-A
QoS: PROTECTED
Reason: Policy priority 20.
```

## 376. DIFF VIEWER

Toda alteração possui diff. Dois modos: HUMAN; TECHNICAL.

## 377. HUMAN DIFF

Exemplo:

```
+ Adicionado link ISP-B
+ Criada VLAN 300
~ ISP-A deixou de ser único default
+ Failover ISP-A → ISP-B.
```

## 378. TECHNICAL DIFF

Pode mostrar: candidate route; nftables diff; manager-specific config; TC policy. Não editar raw text por default.

## 379. CANDIDATE BAR

Quando houver mudanças não aplicadas, banner fixo:

```
● 4 alterações pendentes
[Descartar] [Revisar] [Aplicar]
```

## 380. APPLY BUTTON

O botão **APLICAR** é uma operação crítica. Não é submit simples.

## 381. APPLY STATE MACHINE

Fluxo obrigatório: PRECHECK → VALIDATING → SIMULATING → MANAGEMENT SAFETY CHECK → BACKUP → STAGING → APPLYING → VERIFYING → WAITING_CONFIRMATION → COMMITTED.

Em falha: ROLLING_BACK → RESTORED.

## 382. APPLY MODAL

Ao clicar Aplicar, abrir modal:

```
REVISÃO DE ALTERAÇÕES
Mudanças: 4
Impacto: Routing + SD-WAN
Management risk: LOW / MEDIUM / HIGH
SSH impact: NONE / POSSIBLE
Web impact: NONE / POSSIBLE
[Cancelar] [Simular novamente] [Aplicar com proteção]
```

## 383. MANAGEMENT ACCESS PROTECTION

Antes de qualquer futura APPLY real, identificar: sessão web atual; source IP do browser; source network; ingress interface; SSH sessions ativas; source IP das SSH sessions; management interface; management route; break-glass path.

## 384. CURRENT WEB SESSION PROTECTION

Backend deve conhecer: management client IP; local management endpoint; routing path. Candidate não pode cortar esse caminho silenciosamente.

## 385. SSH PROTECTION

Inspecionar somente estado necessário de sessões SSH. Registrar: source IP; local IP; interface/route relevante. Nunca registrar senha ou key.

## 386. MANAGEMENT CRITICAL SET

Criar candidate ephemeral: MANAGEMENT_CRITICAL_ENDPOINTS. Pode conter: current Web client; current SSH clients; configured admin networks; break-glass network; health-check endpoint.

## 387. LOCKOUT ANALYZER

Antes de Apply: simular candidate contra management critical set. Perguntas: Web atual continuará chegando? SSH atual continuará chegando? Default route do operador continuará? Return path continuará? Management interface permanecerá UP?

## 388. BLOCK APPLY

Se candidate cortar Web UI e SSH/break-glass sem alternativa comprovada: **BLOCK APPLY**.

Mensagem: "Esta configuração removeria todos os caminhos conhecidos de gerenciamento. Apply bloqueado."

## 389. HIGH-RISK APPLY

Se apenas um caminho permanecer: mostrar HIGH RISK. Exemplo: "Web será perdido. SSH permanecerá via 10.0.0.0/24." Exigir confirmação reforçada.

## 390. COMMIT-CONFIRMED

Toda alteração de networking/firewall que possa afetar gerenciamento deve utilizar: commit-confirmed. Exemplo: Rollback automático em 120 segundos. Botão: [CONFIRMAR CONFIGURAÇÃO].

## 391. APPLY COUNTDOWN

Após Apply:

```
CONFIGURAÇÃO APLICADA TEMPORARIAMENTE
Rollback automático em: 01:47
[Confirmar configuração] [Rollback agora]
```

Countdown animado.

## 392. WATCHDOG INDEPENDENTE

Rollback watchdog não depende de: frontend; React; API process; SQLite. Deve ser independente: broker/timer privilegiado apropriado. Se Control Plane morrer: rollback ainda funciona.

## 393. WEB HEALTH VERIFICATION

Após Apply, verificar: backend reachable; Nginx reachable; management route; current client return path.

## 394. SSH HEALTH VERIFICATION

Não basta: sshd active. Verificar que: management address; routing; firewall policy continuam permitindo caminho previsto.

## 395. GATEWAY HEALTH

Verificar gateways afetados.

## 396. DNS HEALTH

Se mudança impactar DNS/routing: testar resolução apropriada.

## 397. WAN HEALTH

Se alteração WAN: testar probes.

## 398. FIREWALL HEALTH

Validar: ruleset carregado; syntax válida; expected policy exists.

## 399. ROLLBACK

Rollback deve restaurar: LKG_FIREWALL e/ou LKG_NETWORK dependendo do scope.

## 400. APPLY PROGRESS UI

Mostrar timeline:

```
✓ Candidate validado
✓ Simulação concluída
✓ Management access preservado
✓ Backup criado
✓ Config aplicada
● Verificando conectividade
○ Aguardando confirmação.
```

## 401. APPLY LOG

Drawer: Log técnico. Exemplo:

```
14:32:01 validation PASS
14:32:02 route simulation PASS
14:32:03 management-lockout PASS
14:32:04 snapshot PASS
14:32:05 apply BEGIN
...
```

## 402. NÃO MOSTRAR SHELL COMMAND POR DEFAULT

Log normal: semantic. Advanced: technical operations. Nunca secrets.

## 403. APPLY FAILURE UX

Se falhar:

```
CONFIGURAÇÃO NÃO APLICADA
Reason: Gateway validation failed.
Rollback: SUCCESS.
Current state: LAST_KNOWN_GOOD.
```

## 404. LOST WEB SESSION

Se browser cair durante apply: watchdog não recebe confirmation. Rollback automático.

## 405. LOST API

Mesmo comportamento. No confirmation: rollback.

## 406. MANUAL CONFIRMATION

Só confirmar após: health checks PASS e operator click. Opcionalmente auto-confirm apenas para classes extremamente seguras no futuro. Default: manual.

## 407. CURRENT SESSION AWARENESS

Na tela mostrar:

```
Você está administrando através de:
Interface: MGMT
Client: 10.10.1.25
Protocol: HTTPS.
Candidate afetará: NO.
```

## 408. SSH AWARENESS

Mostrar: "2 sessões SSH administrativas ativas. Candidate impact: NONE." Sem expor dados sensíveis desnecessários.

## 409. BREAK-GLASS

Configurar uma rede de gerenciamento break-glass. Alterações que removam essa rede: warning crítico.

## 410. FORCE APPLY

Não oferecer FORCE APPLY facilmente. Se existir futuramente: apenas SUPER_ADMIN; reauth; MFA; motivo; audit; countdown; commit-confirmed obrigatório.

## 411. UNDO

Antes de apply: Undo candidate changes. Depois de committed: "Reverter para configuração anterior" gera NOVO candidate. Não faz rollback silencioso de histórico.

## 412. HISTORY

Tela: Configuração → Histórico. Cada versão: timestamp; operator; reason; diff; result; health result.

## 413. VERSION COMPARE

Selecionar: Version 154 vs Version 162. Mostrar diff.

## 414. TIMELINE ANIMADA

Audit/config timeline visual. Eventos: created; edited; approved; applied; rolled back; confirmed.

## 415. SD-WAN UX

Página extremamente visual. Links como cards ordenáveis. Drag: ISP-B acima ISP-A gera candidate de priority. Não aplica.

## 416. LINK ADD UX

Botão: + Link — abre drawer/wizard. Poucos cliques.

## 417. QUALITY SCORE VISUAL

Gauge animado: 97 — EXCELLENT. Submetrics: Latency; Loss; Jitter; Availability.

## 418. FAILOVER VISUAL

Quando ISP-A cai: topology edge fica degraded. Animated traffic path muda para ISP-B. Mostrar: FAILOVER ACTIVE.

## 419. FAILOVER EVENT

Toast: "ISP-A indisponível. Novas sessões direcionadas para ISP-B." Detalhes.

## 420. LINK RECOVERY

Toast: "ISP-A recuperado. Aguardando período de estabilidade: 42s."

## 421. DRAG WAN PRIORITY

Ordenar: 1 ISP-A; 2 ISP-B; 3 Starlink; 4 LTE. Drag-and-drop.

## 422. DYNAMIC MODE

Quando SD-WAN for dynamic: ranking aparece automaticamente. Não permitir drag priority se mode não usar static order, ou explicar efeito.

## 423. VLAN UX

Tabela + visual. + VLAN. Drag grouping opcional. Color labels.

## 424. NETWORK MAP

React Flow pode permitir: drag visual nodes. Mas mover node na tela: não altera rede. Apenas layout.

## 425. CREATE CONNECTION

Não permitir conectar nodes arbitrariamente no React Flow e aplicar topologia sem wizard. Topology editor deve converter intenção em candidate validado.

## 426. DASHBOARD CUSTOMIZÁVEL

Widgets drag-and-drop. Usuário escolhe: WAN quality; Threats; VPN; Sessions; QoS; CPU; Geo; Top ASN. Salvar layout por usuário.

## 427. MOBILE / RESPONSIVE

Embora desktop-first: telas de monitoramento devem funcionar em mobile. Operações críticas de apply no mobile: permitidas somente se UX tiver espaço/segurança suficiente. Nunca esconder warning crítico.

## 428. KEYBOARD NAVIGATION

Suportar navegação por teclado. Acessibilidade. Focus management.

## 429. EMPTY STATES

Nunca tela vazia. Exemplo: "Nenhum segundo link configurado. [ + Adicionar Link ]".

## 430. ERROR STATES

Erros explicativos. Não: "Error 500". Mostrar: "Não foi possível ler o estado do link. Detalhes técnicos: ...".

## 431. UNKNOWN STATES

Não substituir desconhecido por zero. Mostrar: N/A; UNKNOWN; NOT OBSERVED.

## 432. SKELETONS

Loading com skeleton. Evitar layout jumps.

## 433. OPTIMISTIC UI

Usar apenas para operações reversíveis e não críticas. Nunca mostrar firewall config como aplicada antes de VERIFY.

## 434. CRITICAL OPERATION UI

Para: Apply firewall; Apply routing; VPN revoke; User privilege change — mostrar estado authoritative do backend.

## 435. TOASTS

Toasts para: success; warning; failure. Mas operação crítica precisa também de persistent status.

## 436. NOTIFICATION CENTER

Bell icon. Alertas: WAN; threat; certificate; disk; conntrack; configuration; rollback.

## 437. INCIDENT UX

Incident view animada. Timeline. Top sources. Affected link. Policies. Mitigation.

## 438. THREAT MAP

Geo heatmap. Animated pulses opcionais. Não exagerar a ponto de consumir GPU/CPU do client.

## 439. PERFORMANCE FRONTEND

Mesmo com muitas animações: 60 fps target quando razoável. Evitar re-render global. Memoization adequada. Virtualization. Lazy routes. Code splitting.

## 440. WEBGL / CANVAS

Pode usar quando houver ganho real para: large topology; heatmap; charts. Não introduzir complexidade sem benchmark.

## 441. ANIMATION BUDGET

Animações devem rodar no browser. Nunca gerar carga no firewall server apenas para animação.

## 442. LIVE DATA RATE

UI pode receber 1 atualização/s para indicadores críticos. Outros: 5s / 10s. Adaptativo sob pressão.

## 443. BACKPRESSURE VISUAL

Se telemetry degradar: badge TELEMETRY DEGRADED. Não fingir live.

## 444. ROLE-AWARE UI

Menus/ações conforme RBAC. READ_ONLY: sem Apply. VPN_OPERATOR: VPN only. NETWORK_ADMIN: network actions. SUPER_ADMIN: global.

## 445. NÃO CONFIAR NO FRONTEND PARA SEGURANÇA

Botão escondido não é autorização. Backend sempre valida RBAC.

## 446. REAUTH

Apply crítico pode exigir reautenticação. Exemplo: senha/MFA.

## 447. FOUR-EYES UX

Quando configurado: [Solicitar aplicação] em vez de [Aplicar]. Outro operador: Aprova.

## 448. APPROVAL INBOX

Tela: Aprovações. Mostrar: requester; change; risk; diff; simulation; reason.

## 449. COMMENTS

Operadores podem comentar em change request. Auditado.

## 450. CHANGE REASON

Apply exige: Motivo da alteração. Obrigatório para mudanças críticas.

## 451. RISK SCORE

Backend calcula: LOW; MEDIUM; HIGH; CRITICAL. Fatores: management impact; route impact; firewall policy scope; number of interfaces; NAT; default route; WAN.

## 452. RISK UI

Apply modal mostra:

```
Risk: HIGH.
Reasons:
Default route changed.
Management interface affected.
2 active SSH sessions may be impacted.
```

## 453. PREVIEW MANAGEMENT PATH

Mostrar visualmente:

```
Current:   Admin → MGMT → Firewall
Candidate: Admin → MGMT → Firewall
✓ Preserved.
```

## 454. IF PATH CHANGES

```
Candidate: Admin → ISP-A → Firewall
Current:   Admin → MGMT.
```

Warning.

## 455. LOCKOUT TESTS

Criar testes automatizados para: remove management subnet; remove SSH allow; change default route; remove Web interface IP; change VLAN containing operator; change NAT affecting management. Apply deve bloquear ou commit-confirmed rollback.

## 456. BROWSER TESTS

Usar Playwright ou ferramenta equivalente. Testar: drag; drop; wizard; candidate; review; simulate; apply LAB; countdown; confirm; rollback.

## 457. VISUAL REGRESSION

Screenshots determinísticos para páginas críticas. Não depender apenas de snapshot excessivo.

## 458. COMPONENT TESTS

Testar: forms; validation; rule builder; object picker; apply modal; timeline; status states.

## 459. E2E LAB

Frontend → API → candidate → broker LAB → kernel namespace → verify → UI. Isso prova integração real.

## 460. NO FAKE DATA

Produção: dados reais. Dev: fixtures claramente identificadas. Nunca mostrar demo data silenciosamente.

## 461. DESIGN SOURCE

Criar: frontend/src/design-system/; frontend/src/components/; frontend/src/features/. Evitar componente monolítico gigante.

## 462. FEATURE STRUCTURE

Exemplo: features/network/; features/firewall/; features/sdwan/; features/vpn/; features/security/; features/users/.

## 463. API STATE

Usar Query library para: cache; refetch; invalidations; loading states; errors. Não criar fetch espalhado.

## 464. FORMS

Schemas compartilhados quando viável. Frontend validation: UX. Backend validation: authoritative.

## 465. WEBSOCKET/SSE

Para live state: SSE ou WebSocket. Definir reconnection/backoff.

## 466. CONNECTION STATUS

UI mostra: LIVE; RECONNECTING; OFFLINE.

## 467. OFFLINE / DISCONNECTED FRONTEND

Se perder API: não permitir operações críticas. Mostrar: "CONTROL PLANE DISCONNECTED. Dataplane may continue operating."

## 468. DATAPLANE INDEPENDENCE MESSAGE

Se UI/API cair: não mostrar "firewall offline" automaticamente. Distinguir: Control Plane Offline de Firewall Data Plane Down.

## 469. HELP SYSTEM

Inline help. Tooltips. "Saiba mais". Não obrigar documentação externa para operações básicas.

## 470. CONTEXT HELP

Exemplo — MTU. Tooltip: "Define o maior frame/pacote permitido nesta interface..." com link para documentação interna.

## 471. ADVANCED WARNINGS

Não assustar usuário normal com kernel terms. Advanced drawer pode explicar.

## 472. PRODUCT TOUR

Primeiro acesso: tour opcional. Dashboard; Network; Firewall; SD-WAN; VPN; Apply.

## 473. WIZARD FIRST RUN

Configura apenas produto. NÃO reconfigura firewall atual. Detecta: interfaces; firewall owner; VPN; WANs. Mostra: OBSERVE_ONLY.

## 474. APPLY DISABLED INITIALLY

Enquanto ADOPTION_NOT_AUTHORIZED: botão Apply desabilitado. Tooltip: "Aplicação ao host ainda não foi autorizada para este módulo." Simulation continua disponível.

## 475. MODULE GATE BADGE

Exemplo: Firewall Policies — OBSERVE ONLY. VPN Client Lifecycle — WRITE ENABLED.

## 476. NO HIDDEN MUTATION

Nenhum toggle, drag ou wizard gera mutação no host sem Apply. Tudo cria candidate.

## 477. AUTOSAVE CANDIDATE

Pode salvar draft automaticamente no banco. Não aplica.

## 478. UNSAVED STATE

Mostrar: Draft saved ou Unsaved.

## 479. MULTI-TAB SAFETY

Detectar concorrência de edição. Optimistic locking/version IDs. Se outro admin alterou candidate: conflict.

## 480. CONFIG VERSION

Cada candidate: version; base running version. Não aplicar candidate baseado em state antigo sem revalidation.

## 481. DRIFT UX

Se host mudou por CLI: DRIFT DETECTED. Mostrar: "Observed state changed since candidate creation." [Compare] [Rebase candidate]. Não aplicar silenciosamente.

## 482. OBSERVED VS CANDIDATE VIEW

Toggle: OBSERVED; CANDIDATE; DIFF.

## 483. AUDIT UX

Timeline pesquisável. Filtros: user; action; module; result; date.

## 484. CONFIG EXPORT

Botão: Export. JSON / CSV onde aplicável. Não secrets.

## 485. SCREENSHOT-FRIENDLY

Dashboards importantes devem ficar legíveis em screenshots e relatórios.

## 486. PRINT/PDF

Relatórios podem oferecer layout print-friendly. Não bloquear core em geração PDF pesada.

## 487. I18N

pt-BR default. Arquitetura pronta para English. Strings não hardcoded espalhadas.

## 488. TIMEZONE

Internamente UTC. UI mostra timezone configurado.

## 489. NUMERIC FORMATTING

Mbps/Gbps; ms; %; PPS; BPS; bytes. Unidades coerentes.

## 490. HUMAN VALUES

Exemplo: 1.24 Gbps e tooltip: 1,240,000,000 bit/s.

## 491. STATUS HISTORY

Hover em health: últimos estados.

## 492. APPLY BUTTON POSITION

Operações críticas possuem botão sempre visível no candidate bar. Não esconder Apply no fim de página longa.

## 493. APPLY BUTTON STATES

Disabled; Ready; Validating; Applying; Verify; Confirm; Rollback. Cada estado visual distinto.

## 494. APPLY CONFIRMATION

Nunca usar "Tem certeza?" somente. Mostrar contexto real.

## 495. EXAMPLE CONFIRM

```
Você está prestes a alterar:
2 rotas
1 interface
1 política SD-WAN.

Gerenciamento:
Web ✓
SSH ✓
Break-glass ✓

Rollback automático: 120 s.

[Aplicar com proteção]
```

## 496. DANGEROUS DELETE

Excluir: WAN; VLAN; zone; route; policy — somente se dependency graph permitir. Mostrar dependências.

## 497. DEPENDENCY GRAPH

Exemplo: "VLAN 100 é usada por: 3 firewall policies; 1 DHCP scope; 1 route; 2 objects." Não permitir delete sem resolução.

## 498. DELETE UX

"Remover VLAN" gera candidate. Não host mutation imediata.

## 499. IMPORT CURRENT CONFIG

Import UI: Observed firewall → Import model. Mostrar: Supported; Partial; Opaque.

## 500. OPAQUE RULE UX

Regras não compreendidas: OPAQUE / UNMANAGED. Não permitir editar semanticamente. Mostrar raw em Advanced.

## 501. NO SILENT LOSS

Se candidate renderer não representa uma regra opaque: BLOCK APPLY.

## 502. HEALTH PANEL

Always visible: DATA PLANE; CONTROL PLANE; OBSERVABILITY; ANALYTICS; SECURITY; INTEGRATIONS.

## 503. GLOBAL DEGRADED BANNER

Se telemetry cair: não esconder.

## 504. OPERATOR CONFIDENCE

Toda operação deve responder: O que vai mudar? Por quê? Qual impacto? Como voltar?

## 505. UX ACCEPTANCE CRITERIA

A feature não está pronta apenas porque API existe. Precisa existir: menu; route; render; real data; loading; empty state; error state; permissions; browser test.

## 506. PRODUCT INTEGRATION GATE

Para toda feature: NAVIGATION PASS; ROUTE PASS; RENDER PASS; REAL DATA PASS; RBAC PASS; E2E PASS.

## 507. FRONTEND PERFORMANCE GATE

Medir: bundle; route lazy-loading; render time; large table; React Flow large graph. Não permitir que 1000 interfaces congelem browser.

## 508. 1000 INTERFACES UX

Usar: search; filter; group; virtual list; pagination when appropriate. Não mostrar 1000 cards animados simultaneamente.

## 509. MASS OPERATIONS

Selecionar múltiplas interfaces. Bulk actions. Mas qualquer alteração gera candidate.

## 510. FILTERS

Persistir filtros por usuário.

## 511. FAVORITES

Permitir favoritar: links; policies; interfaces; devices.

## 512. QUICK ACTIONS

Dashboard: + Link; + VLAN; + Rule; + VPN Client; Simular tráfego; Ver incidentes.

## 513. NO ECONOMY OF UX

Não reduzir frontend a CRUD básico. Invista em: microinteractions; context; visualization; animation; state explanation; guided workflows. Mas nunca sacrificar: correctness; performance; security.

## 514. DOCUMENTAÇÃO DE UX

Criar: docs/ux/UX-ARCHITECTURE.md; docs/ux/DESIGN-SYSTEM.md; docs/ux/APPLY-SAFETY-UX.md; docs/ux/NETWORK-WIZARDS.md; docs/ux/FIREWALL-RULE-EDITOR.md; docs/ux/SDWAN-UX.md.

## 515. STORYBOOK / COMPONENT CATALOG

Se resource/build strategy permitir: usar component catalog off-host. Não instalar serviço Storybook permanentemente no firewall.

## 516. FINAL UX PRINCIPLE

O produto deve transmitir: "Eu sei exatamente o que o sistema vai fazer antes de clicar Aplicar." E depois: "Eu consigo ver exatamente o que aconteceu."

## 517. REGRA FINAL DO APPLY

Nenhuma alteração capaz de cortar acesso administrativo pode ser permanentemente confirmada sem: management path simulation + health verification + commit-confirmed + rollback independente.

## 518. RESULTADO

Incorporar integralmente este complemento ao FIREWALL_CONTROL_ENTERPRISE_PROMPT_v5.md, gerando FIREWALL_CONTROL_ENTERPRISE_PROMPT_v6.md com a UX/UI/GUI como requisito de primeira classe. Não remover nenhum requisito de segurança anterior.

O resultado final deve ser: backend tecnicamente sofisticado + frontend extremamente intuitivo + experiência visual moderna + zero mutação silenciosa + proteção contra lockout.

PRODUCTION MUTATIONS DURING DEVELOPMENT: 0.

## 519. ESTADO DE EXECUÇÃO (v6)

- Firewall de produção permanece **READ ONLY**; estado global **ADOPTION_NOT_AUTHORIZED** (todos os gates, incluindo os de networking, NOT_AUTHORIZED).
- Build do frontend pendente de autorização do owner (**HS-2**: npm off-host ou usuário sem privilégio `fwctl-build`, com lockfile).
- Testes de browser/Playwright (E2E, visual regression) rodam somente onde houver browser e build disponíveis — nunca no firewall de produção.
- Versões de bibliotecas devem ser confirmadas contra a documentação atual dos pacotes no momento do build (UX §331).
