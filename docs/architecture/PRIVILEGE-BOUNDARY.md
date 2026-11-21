# PRIVILEGE-BOUNDARY

| Processo | Usuário | Capabilities | Interface | Pode alterar host? | Instalado no firewall real? |
|---|---|---|---|---|---|
| fw-control-api | `fw-control` | nenhuma | TCP 127.0.0.1:8744 | não | sim |
| nginx (produto) | www-data | padrão do nginx | TCP 127.0.0.1:8743 | não | sim (após autorização HS-3) |
| fw-control-collector | `fw-control` | nenhuma | — (cliente do snapshot-helper) | não | sim |
| fw-control-snapshot-helper | root, socket-activated | `CAP_NET_ADMIN` (necessária para ler netlink nft/conntrack; **não** é read-only por natureza, por isso fica isolada aqui) | AF_UNIX `/run/fw-control/snapshot.sock`, SO_PEERCRED = `fw-control` | não: só executa a allowlist enumerada de listagens | sim |
| fw-control-diagnostics | root, socket-activated | `CAP_NET_RAW` | AF_UNIX `/run/fw-control/diagnostics.sock` | não (ping/traceroute/route get/DNS lookup tipados, com timeout) | sim (desabilitado por padrão) |
| fw-control-broker-write | root | `CAP_NET_ADMIN`, `CAP_SYS_ADMIN` (netns) | AF_UNIX `/run/fw-control/broker.sock` | só em netns `fwc-lab-*` | **NÃO** (só no pacote `fw-control-lab`) |

Nenhum componente privilegiado escuta em TCP. Nenhum aceita shell, caminho arbitrário, unidade systemd arbitrária ou escrita arbitrária de arquivo.
