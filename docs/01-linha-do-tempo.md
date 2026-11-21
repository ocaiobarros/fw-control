# 01 — Linha do tempo (fatos com data)

| Data | Evento | Fonte |
|---|---|---|
| 2026-02-09 | `/etc/nftables.conf` (padrão com `flush ruleset`) | mtime do arquivo |
| 2026-09-29/30 | Pacote de cutover gerado (BitControl → MOOOTECH) | `/opt/mooo-cutover/CHECKLIST-CUTOVER-INFRAMAIS.md` |
| 2026-10-01 | Início do wtmp / primeiro boot registrado | `last -x` |
| 2026-10-02 | CA `InfraMais-CA-2026` emitida (expira 2036-10-02) | `ca.crt` |
| 2026-10-03 | 4 reboots no mesmo dia (instalação/ajustes) | `journalctl --list-boots` |
| 2026-10-05 | CRL do OpenVPN gerada (1 certificado revogado) | `infra-crl.pem` |
| 2026-10-23 07:57 | Boot atual (kernel 6.8.0-147) | uptime 29 dias |
| 2026-10-27 | `mooo-input-fw.sh` criado (filtro de INPUT); backups `.bak-20261027` | cabeçalho do script |
| 2026-11-18 | Netplan `60-mikrotik-p30.yaml` (enlace /30 MikroTik, enp1s0) | comentário do arquivo |
| 2026-11-21 16:03 | Baseline forense do FIREWALL CONTROL | `/root/fw-discovery/snapshots/BASELINE-20261121T160313` |
