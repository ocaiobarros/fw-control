# QOS — recorte da STANDARDS-MATRIX

Fonte única: `tools/gen-standards`.

| STANDARD | TITLE | STATUS ATUAL (RFC Editor) | BCP/STD | OBSOLETES | OBSOLETED BY | UPDATED BY | PRIORITY | FEATURE | APPLICABLE | SECTION | REQUIREMENT | IMPLEMENTATION | TEST | PRODUCTION OBS. | STATUS | NOTES |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RFC2474 | Definition of the Differentiated Services Field (DS Field) in the IPv4 and IPv6 Headers | PROPOSED STANDARD | - | RFC1349, RFC1455 |  | RFC3168, RFC3260, RFC8436 | P0 | DS field | APPLICABLE | §3 | não reescrever DSCP sem política | sem regras DSCP | - | C-QOS-DS | OBSERVED_ONLY | módulo QoS: PENDING_EXTERNAL_LAB |
| RFC2475 | An Architecture for Differentiated Services | INFORMATIONAL | - |  |  | RFC3260 | P0 | Arquitetura DiffServ | APPLICABLE | - | - | - | - | - | NOT_IMPLEMENTED | - |
| RFC2597 | Assured Forwarding PHB Group | PROPOSED STANDARD | - |  |  | RFC3260 | P1 | AF PHB | CONDITIONAL | - | - | - | - | - | NOT_IMPLEMENTED | - |
| RFC3246 | An Expedited Forwarding PHB (Per-Hop Behavior) | PROPOSED STANDARD | - | RFC2598 |  |  | P1 | EF PHB | CONDITIONAL | - | - | - | - | - | NOT_IMPLEMENTED | - |
| RFC4594 | Configuration Guidelines for DiffServ Service Classes | INFORMATIONAL | - |  |  | RFC5865, RFC8622 | P1 | Service classes | CONDITIONAL | - | PROTECTED/NORMAL/CONSTRAINED não fingem ser classes RFC | - | - | - | NOT_IMPLEMENTED | - |
| RFC3168 | The Addition of Explicit Congestion Notification (ECN) to IP | PROPOSED STANDARD | - | RFC2481 |  | RFC4301, RFC6040, RFC8311, RFC9768 | P1 | ECN | APPLICABLE | §6.1 | não limpar ECN sem política | sem regras ECN | - | C-QOS-ECN | OBSERVED_ONLY | - |
| RFC8311 | Relaxing Restrictions on Explicit Congestion Notification (ECN) Experimentation | PROPOSED STANDARD | - |  |  |  | P1 | ECN experimentação | APPLICABLE | - | - | - | - | - | OBSERVED_ONLY | - |
