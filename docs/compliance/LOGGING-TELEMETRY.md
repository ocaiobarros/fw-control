# LOGGING-TELEMETRY — recorte da STANDARDS-MATRIX

Fonte única: `tools/gen-standards`.

| STANDARD | TITLE | STATUS ATUAL (RFC Editor) | BCP/STD | OBSOLETES | OBSOLETED BY | UPDATED BY | PRIORITY | FEATURE | APPLICABLE | SECTION | REQUIREMENT | IMPLEMENTATION | TEST | PRODUCTION OBS. | STATUS | NOTES |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RFC3339 | Date and Time on the Internet: Timestamps | PROPOSED STANDARD | - |  |  | RFC9557 | P1 | Timestamps | APPLICABLE | §5.6 | UTC ISO 8601 | timeutil.iso | - | - | IMPLEMENTED | - |
| RFC5424 | The Syslog Protocol | PROPOSED STANDARD | - | RFC3164 |  |  | P1 | Syslog | CONDITIONAL | - | - | - | - | C-LOG-5424 | NOT_IMPLEMENTED | - |
| RFC5425 | Transport Layer Security (TLS) Transport Mapping for Syslog | PROPOSED STANDARD | - |  |  | RFC9662 | P2 | Syslog TLS | CONDITIONAL | - | - | - | - | - | NOT_IMPLEMENTED | - |
| RFC7011 | Specification of the IP Flow Information Export (IPFIX) Protocol for the Exchange of Flow Information | INTERNET STANDARD | STD77 | RFC5101 |  |  | P2 | IPFIX | CONDITIONAL | - | não chamar de IPFIX sem o protocolo | - | - | - | NOT_IMPLEMENTED | - |
| RFC7012 | Information Model for IP Flow Information Export (IPFIX) | PROPOSED STANDARD | - | RFC5102 |  |  | P2 | IPFIX IEs | CONDITIONAL | - | - | - | - | - | NOT_IMPLEMENTED | - |
| NIST SP 800-92 | Gestão de logs | - | - |  |  |  | P1 | Gestão de logs | APPLICABLE | GUIDANCE | rate limit de logs | compiler limit+log | - | C-LOG-01 | PASS_OBSERVED | produção: log de drop WAN com limit 10/s (CHG-002) |
