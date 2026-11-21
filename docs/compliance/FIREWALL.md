# FIREWALL — recorte da STANDARDS-MATRIX

Fonte única: `tools/gen-standards`.

| STANDARD | TITLE | STATUS ATUAL (RFC Editor) | BCP/STD | OBSOLETES | OBSOLETED BY | UPDATED BY | PRIORITY | FEATURE | APPLICABLE | SECTION | REQUIREMENT | IMPLEMENTATION | TEST | PRODUCTION OBS. | STATUS | NOTES |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RFC2979 | Behavior of and Requirements for Internet Firewalls | INFORMATIONAL | - |  |  |  | P0 | Comportamento de firewall | APPLICABLE | §3 | não quebrar protocolos legítimos gratuitamente | prelúdios ICMP/ICMPv6; analyzer | - | C-FW-03 | OBSERVED_ONLY | bloqueios intencionais (DoT, torrent) documentados |
| RFC9000 | QUIC: A UDP-Based Multiplexed and Secure Transport | PROPOSED STANDARD | - |  |  |  | P2 | QUIC awareness | CONDITIONAL | - | sem inspeção de conteúdo cifrado | - | - | - | NOT_IMPLEMENTED | - |
| RFC9114 | HTTP/3 | PROPOSED STANDARD | - |  |  |  | P2 | HTTP/3 | CONDITIONAL | - | - | - | - | - | NOT_IMPLEMENTED | - |
| NIST SP 800-41r1 | Política de firewall | - | - |  |  |  | P1 | Política de firewall | APPLICABLE | GUIDANCE | default deny; gerência não exposta | compiler defaults DROP | - | C-IPV4-02 | OBSERVED_ONLY | - |
