# NAT — recorte da STANDARDS-MATRIX

Fonte única: `tools/gen-standards`.

| STANDARD | TITLE | STATUS ATUAL (RFC Editor) | BCP/STD | OBSOLETES | OBSOLETED BY | UPDATED BY | PRIORITY | FEATURE | APPLICABLE | SECTION | REQUIREMENT | IMPLEMENTATION | TEST | PRODUCTION OBS. | STATUS | NOTES |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RFC4787 | Network Address Translation (NAT) Behavioral Requirements for Unicast UDP | BEST CURRENT PRACTICE | BCP127 |  |  | RFC6888, RFC7857 | P0 | NAT UDP (BCP 127) | APPLICABLE | REQ-1..REQ-9 | mapping/filtering/timer ≥ 2 min/hairpin | kernel NAT; compliance C-NAT-UDP-01 | - | C-NAT-UDP-01 | OBSERVED_ONLY | LAB-NAT-UDP pendente |
| RFC7857 | Updates to Network Address Translation (NAT) Behavioral Requirements | BEST CURRENT PRACTICE | BCP127 |  |  |  | P0 | Atualizações NAT | APPLICABLE | - | atualiza 4787/5382/5508 | idem | - | - | OBSERVED_ONLY | - |
| RFC5382 | NAT Behavioral Requirements for TCP | BEST CURRENT PRACTICE | BCP142 |  |  | RFC7857 | P0 | NAT TCP (BCP 142) | APPLICABLE | REQ-5 | established ≥ 2h04m | kernel; C-NAT-TCP-01 | - | C-NAT-TCP-01 | OBSERVED_ONLY | - |
| RFC5508 | NAT Behavioral Requirements for ICMP | BEST CURRENT PRACTICE | BCP148 |  |  | RFC7857 | P1 | NAT ICMP (BCP 148) | APPLICABLE | REQ-3/4 | tradução de erros ICMP | kernel RELATED | - | C-NAT-ICMP | OBSERVED_ONLY | LAB-NAT-ICMP pendente |
| RFC6888 | Common Requirements for Carrier-Grade NATs (CGNs) | BEST CURRENT PRACTICE | BCP127 |  |  |  | P2 | CGN | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC6146 | Stateful NAT64: Network Address and Protocol Translation from IPv6 Clients to IPv4 Servers | PROPOSED STANDARD | - |  |  |  | P2 | NAT64 | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | feature separada de NAT44 |
| RFC6296 | IPv6-to-IPv6 Network Prefix Translation | EXPERIMENTAL | - |  |  |  | P2 | NPTv6 | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | Experimental; não equivale a NAT44 |
