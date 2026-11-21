# 09 — Orçamento de recursos

Baseline (2026-11-21): load 0,2 (4 núcleos), RAM usada ≈1,0 GiB de 3,7 GiB (2,8 GiB disponível com cache), swap ~0,
disco 213 GB livres, softnet sem drops. O checklist do cutover reserva ~1,5 GiB para UniFi/Mongo **no futuro**.

| Componente | MemoryMax | CPU | Disco | Observação |
|---|---|---|---|---|
| fw-control-broker | 64 MiB | CPUWeight=50 | — | ocioso quase sempre |
| fw-control-collector | 128 MiB | CPUQuota=25% | journal ≤ 2 GiB (hard cap) | amostragem a cada 5–10 s |
| fw-control-api (uvicorn, 1 worker) | 192 MiB | CPUWeight=50 | SQLite < 200 MiB | |
| nginx (estático + proxy) | 32 MiB | — | — | 127.0.0.1 |
| **Total produto (sem analytics)** | **≈ 416 MiB** | ≤ 0,5 núcleo médio | ≤ 3 GiB | |
| ClickHouse | ≥ 1–2 GiB práticos | 1 núcleo | 10–50 GiB | **NÃO habilitar neste hardware** |

**Decisão:** neste host, o histórico usa o journal segmentado e rollups em SQLite separado (`history.db`).
ClickHouse fica como consumidor opcional, ativado só com RAM ≥ 8 GiB ou em host remoto. O firewall continua
sem ele; a falta de ClickHouse aparece como `History: DEGRADED/DISABLED`, não como "zero tráfego".
