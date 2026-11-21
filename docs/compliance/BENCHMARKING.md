# BENCHMARKING — recorte da STANDARDS-MATRIX

Fonte única: `tools/gen-standards`.

## Metodologia (RFC 9411) — somente LAB externo
Nunca executar saturação no firewall de produção. Todo relatório deve informar: hardware, kernel, NIC, offloads, tamanho do ruleset, features ativas, tamanhos de pacote, perfil de fluxos, duração, metodologia, CPU e memória. Proibido declarar LINE RATE sem benchmark reproduzível. Estado: **PENDING_EXTERNAL_LAB**.

| STANDARD | TITLE | STATUS ATUAL (RFC Editor) | BCP/STD | OBSOLETES | OBSOLETED BY | UPDATED BY | PRIORITY | FEATURE | APPLICABLE | SECTION | REQUIREMENT | IMPLEMENTATION | TEST | PRODUCTION OBS. | STATUS | NOTES |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RFC9411 | Benchmarking Methodology for Network Security Device Performance | INFORMATIONAL | - | RFC3511 |  |  | INFO | Benchmark NGFW | APPLICABLE | - | metodologia moderna | docs/compliance/BENCHMARKING.md | - | - | BLOCKED | PENDING_EXTERNAL_LAB; obsoleta RFC 3511 |
| RFC3511 | Benchmarking Methodology for Firewall Performance | INFORMATIONAL | - |  | RFC9411 |  | - | Benchmark (antiga) | NOT_APPLICABLE | - | - | - | - | - | OBSOLETED_REFERENCE | usar RFC 9411 |
