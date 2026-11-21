# 02 — Inventário do sistema

| Item | Valor |
|---|---|
| SO / kernel | Ubuntu 24.04.5 LTS / 6.8.0-147-generic (PREEMPT_DYNAMIC) |
| CPU | Intel i5-4590S @ 3,0 GHz, 4 núcleos, 1 nó NUMA |
| RAM | 3,7 GiB (≈1,0 GiB usado, 2,8 GiB disponível), swap 3,7 GiB |
| Disco | LVM ext4 233 GB, 4% usado; inodes 2% usados |
| Load / uptime | 0,20 / 0,19 / 0,08; 29 dias |
| Pacotes | 1117 instalados; destaque: caddy 2.6.2, unbound 1.19.2, isc-dhcp-server 4.4.3, easy-rsa 3.1.7, tailscale 1.104.7, cloud-init 26.2 |
| Gerência de config | nenhum Ansible/Salt/Puppet/Chef; cloud-init instalado (gerou `50-cloud-init.yaml`) |
| netfilter-persistent / ipset / firewalld | ausentes; ebtables-nft sem regras |
| Timers | apenas padrão do Ubuntu (apt, logrotate, sysstat, fstrim, etc.) |
| Cron | `relatorio-acessos.py` a cada 15 min + diário; sysstat; e2scrub |
| NTP | systemd-timesyncd, sincronizado; TZ America/Campo_Grande |
| Syslog | rsyslog local, sem encaminhamento remoto |
| SSH | porta 22 em 0.0.0.0 e [::]; `PermitRootLogin without-password`; `PasswordAuthentication yes` |
| Monitoramento | sysstat; sem SNMP/Zabbix/Prometheus exporter |
| Containers | nenhum |

## Pacotes adicionados pelo desenvolvimento (2026-11-21, antes do complemento de instrução)

`python3-fastapi python3-uvicorn python3-pydantic python3-argon2 python3-pyotp python3-pytest python3-httpx
python3-multipart nodejs npm` com `--no-install-recommends`. Bibliotecas e toolchain, nenhum serviço.
O needrestart **adiou** todas as reinicializações (nenhum serviço foi reiniciado). Snapshot pós-apt: `NO UNAUTHORIZED CHANGE`.
