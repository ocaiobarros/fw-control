# IPV6 — recorte da STANDARDS-MATRIX

Fonte única: `tools/gen-standards`.

| STANDARD | TITLE | STATUS ATUAL (RFC Editor) | BCP/STD | OBSOLETES | OBSOLETED BY | UPDATED BY | PRIORITY | FEATURE | APPLICABLE | SECTION | REQUIREMENT | IMPLEMENTATION | TEST | PRODUCTION OBS. | STATUS | NOTES |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RFC8200 | Internet Protocol, Version 6 (IPv6) Specification | INTERNET STANDARD | STD86 | RFC2460 |  | RFC9673 | P0 | IPv6 | APPLICABLE | - | IPv6 com mesma importância | modelo dual-stack; compiler por família | backend/tests/test_core.py | C-IPV6-04 | TESTED | obsoleta RFC 2460 |
| RFC4443 | Internet Control Message Protocol (ICMPv6) for the Internet Protocol Version 6 (IPv6) Specification | INTERNET STANDARD | STD89 | RFC2463 |  | RFC4884 | P0 | ICMPv6 | APPLICABLE | §2.4 | mensagens de erro preservadas | compiler icmpv6_essentials | backend/tests/test_core.py | C-IPV6-01 | TESTED | - |
| RFC4861 | Neighbor Discovery for IP version 6 (IPv6) | DRAFT STANDARD | - | RFC2461 |  | RFC5942, RFC6980, RFC7048, RFC7527, RFC7559, RFC8028, RFC8319, RFC8425, RFC9131, RFC9685, RFC9762, RFC9926 | P0 | Neighbor Discovery | APPLICABLE | §6/§7 | NS/NA/RS/RA com hoplimit 255 | compiler: ND hoplimit 255 | backend/tests/test_core.py | C-IPV6-02 | TESTED | - |
| RFC4862 | IPv6 Stateless Address Autoconfiguration | DRAFT STANDARD | - | RFC2462 |  | RFC7527, RFC9762 | P0 | SLAAC | APPLICABLE | - | não bloquear RA/ND | idem ND | - | C-IPV6-02 | OBSERVED_ONLY | - |
| RFC8201 | Path MTU Discovery for IP version 6 | INTERNET STANDARD | STD87 | RFC1981 |  |  | P0 | PMTUD IPv6 | APPLICABLE | §4 | Packet Too Big nunca filtrado | compiler + analyzer ICMPV6_ESSENTIALS_OFF | backend/tests/test_core.py | C-IPV6-01 | TESTED | obsoleta RFC 1981 |
| RFC4890 | Recommendations for Filtering ICMPv6 Messages in Firewalls | INFORMATIONAL | - |  |  |  | P0 | Filtragem ICMPv6 | APPLICABLE | §4.3/§4.4 | lista de mensagens que não devem ser descartadas | compiler + analyzer | backend/tests/test_core.py | C-IPV6-01 | TESTED | Informational |
| RFC6092 | Recommended Simple Security Capabilities in Customer Premises Equipment (CPE) for Providing Residential IPv6 Internet Service | INFORMATIONAL | - |  |  |  | P1 | CPE IPv6 | CONDITIONAL | §3 | filtragem de trânsito IPv6 | compiler forward IPv6 | - | C-IPV6-04 | NOT_APPLICABLE | aplicável se IPv6 forwarding for habilitado |
| RFC9099 | Operational Security Considerations for IPv6 Networks | INFORMATIONAL | - |  |  |  | P1 | Segurança operacional IPv6 | APPLICABLE | §2.3 | não expor gerência via IPv6 WAN | compliance C-IPV6-03 | - | C-IPV6-03 | OBSERVED_ONLY | - |
| RFC6980 | Security Implications of IPv6 Fragmentation with IPv6 Neighbor Discovery | PROPOSED STANDARD | - |  |  |  | P1 | ND e fragmentação | CONDITIONAL | §5 | não processar ND fragmentado | kernel | - | - | NOT_IMPLEMENTED | detecção futura |
| RFC7112 | Implications of Oversized IPv6 Header Chains | PROPOSED STANDARD | - |  |  |  | P1 | Header chain | CONDITIONAL | §5 | primeiro fragmento com cadeia completa | kernel | - | - | NOT_IMPLEMENTED | - |
| RFC7113 | Implementation Advice for IPv6 Router Advertisement Guard (RA-Guard) | INFORMATIONAL | - |  |  |  | P1 | RA-Guard | CONDITIONAL | - | considerações de RA-Guard | - | - | - | NOT_APPLICABLE | função de switch |
| RFC1981 | Path MTU Discovery for IP version 6 | DRAFT STANDARD | - |  | RFC8201 |  | - | PMTUD IPv6 (antiga) | NOT_APPLICABLE | - | - | - | - | - | OBSOLETED_REFERENCE | usar RFC 8201 |
