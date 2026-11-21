# ROUTING — recorte da STANDARDS-MATRIX

Fonte única: `tools/gen-standards`.

| STANDARD | TITLE | STATUS ATUAL (RFC Editor) | BCP/STD | OBSOLETES | OBSOLETED BY | UPDATED BY | PRIORITY | FEATURE | APPLICABLE | SECTION | REQUIREMENT | IMPLEMENTATION | TEST | PRODUCTION OBS. | STATUS | NOTES |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RFC4271 | A Border Gateway Protocol 4 (BGP-4) | DRAFT STANDARD | - | RFC1771 |  | RFC4724, RFC6286, RFC6608, RFC6793, RFC7606, RFC7607, RFC7705, RFC8212, RFC8654, RFC9072, RFC9687, RFC9774 | P1 | BGP | CONDITIONAL | - | - | - | - | C-RT-BGP | NOT_APPLICABLE | - |
| RFC4760 | Multiprotocol Extensions for BGP-4 | DRAFT STANDARD | - | RFC2858 |  | RFC7606 | P1 | MP-BGP | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC6793 | BGP Support for Four-Octet Autonomous System (AS) Number Space | PROPOSED STANDARD | - | RFC4893 |  |  | P1 | ASN 32-bit | APPLICABLE | - | ASN de 32 bits | model.AddressObject ASN ≤ 4294967295 | backend/tests/test_core.py | - | TESTED | - |
| RFC8212 | Default External BGP (EBGP) Route Propagation Behavior without Policies | PROPOSED STANDARD | - |  |  |  | P1 | eBGP default | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC7454 | BGP Operations and Security | BEST CURRENT PRACTICE | BCP194 |  |  |  | P1 | BCP 194 | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC7606 | Revised Error Handling for BGP UPDATE Messages | PROPOSED STANDARD | - |  |  |  | P1 | BGP UPDATE errors | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC9234 | Route Leak Prevention and Detection Using Roles in UPDATE and OPEN Messages | PROPOSED STANDARD | - |  |  |  | P1 | BGP roles | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC2328 | OSPF Version 2 | INTERNET STANDARD | STD54 | RFC2178 |  | RFC5709, RFC6549, RFC6845, RFC6860, RFC7474, RFC8042, RFC9355, RFC9454 | P1 | OSPFv2 | CONDITIONAL | - | - | - | - | C-RT-OSPF | NOT_APPLICABLE | - |
| RFC5340 | OSPF for IPv6 | PROPOSED STANDARD | - | RFC2740 |  | RFC6845, RFC6860, RFC7503, RFC8362, RFC9454 | P1 | OSPFv3 | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC5709 | OSPFv2 HMAC-SHA Cryptographic Authentication | PROPOSED STANDARD | - |  |  | RFC7474 | P1 | OSPF auth | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC7474 | Security Extension for OSPFv2 When Using Manual Key Management | PROPOSED STANDARD | - |  |  |  | P1 | OSPF security | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC9568 | Virtual Router Redundancy Protocol (VRRP) Version 3 for IPv4 and IPv6 | PROPOSED STANDARD | - | RFC5798 |  |  | P1 | VRRPv3 | CONDITIONAL | - | - | - | - | C-HA-VRRP | NOT_APPLICABLE | obsoleta RFC 5798 |
| RFC5880 | Bidirectional Forwarding Detection (BFD) | PROPOSED STANDARD | - |  |  | RFC7419, RFC7880, RFC8562, RFC9747 | P1 | BFD | CONDITIONAL | - | não usar contra endpoints públicos | probe kinds sem BFD público | - | C-RT-BFD | NOT_APPLICABLE | - |
| RFC8028 | First-Hop Router Selection by Hosts in a Multi-Prefix Network | PROPOSED STANDARD | - |  |  |  | P1 | IPv6 multi-prefix | CONDITIONAL | §3 | saída coerente com prefixo de origem | validate_network IPV6_MULTIHOMING | backend/tests/test_sdwan.py | - | IMPLEMENTED | - |
| RFC4191 | Default Router Preferences and More-Specific Routes | PROPOSED STANDARD | - |  |  |  | P2 | Router preferences | CONDITIONAL | - | - | - | - | - | NOT_IMPLEMENTED | - |
| RFC3393 | IP Packet Delay Variation Metric for IP Performance Metrics (IPPM) | PROPOSED STANDARD | - |  |  |  | P1 | IPDV (jitter) | APPLICABLE | §2 | fórmula definida | sdwan: média /RTT_i−RTT_i−1/ (IPDV ida-e-volta) | backend/tests/test_sdwan.py | - | TESTED | aplicado a RTT; documentado |
| RFC5481 | Packet Delay Variation Applicability Statement | INFORMATIONAL | - |  |  |  | P1 | PDV vs IPDV | APPLICABLE | - | - | relatamos IPDV | - | - | IMPLEMENTED | Informational |
| RFC7679 | A One-Way Delay Metric for IP Performance Metrics (IPPM) | INTERNET STANDARD | STD81 | RFC2679 |  |  | P2 | One-way delay | CONDITIONAL | - | - | usamos RTT (RFC 2681) | - | - | NOT_IMPLEMENTED | - |
| RFC7680 | A One-Way Loss Metric for IP Performance Metrics (IPPM) | INTERNET STANDARD | STD82 | RFC2680 |  |  | P1 | Loss metric | APPLICABLE | - | - | loss_pct ida-e-volta (documentado) | backend/tests/test_sdwan.py | - | TESTED | - |
| RFC2681 | A Round-trip Delay Metric for IPPM | PROPOSED STANDARD | - |  |  |  | P1 | Round-trip delay | APPLICABLE | - | - | mediana de RTT | backend/tests/test_sdwan.py | - | TESTED | - |
| RFC5798 | Virtual Router Redundancy Protocol (VRRP) Version 3 for IPv4 and IPv6 | PROPOSED STANDARD | - | RFC3768 | RFC9568 |  | - | VRRPv3 (antiga) | NOT_APPLICABLE | - | - | - | - | - | OBSOLETED_REFERENCE | usar RFC 9568 |
| IEEE 802.1AX/802.3ad | LACP/bonding | - | - |  |  |  | P2 | LACP/bonding | CONDITIONAL | IEEE | não confundir com multi-WAN | network.Bond | - | - | IMPLEMENTED | só modelagem |
