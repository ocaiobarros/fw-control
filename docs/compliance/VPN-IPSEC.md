# VPN-IPSEC — recorte da STANDARDS-MATRIX

Fonte única: `tools/gen-standards`.

| STANDARD | TITLE | STATUS ATUAL (RFC Editor) | BCP/STD | OBSOLETES | OBSOLETED BY | UPDATED BY | PRIORITY | FEATURE | APPLICABLE | SECTION | REQUIREMENT | IMPLEMENTATION | TEST | PRODUCTION OBS. | STATUS | NOTES |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RFC4301 | Security Architecture for the Internet Protocol | PROPOSED STANDARD | - | RFC2401 |  | RFC6040, RFC7619 | P0 | IPsec arquitetura | CONDITIONAL | - | - | - | - | C-VPN-IPSEC | NOT_APPLICABLE | - |
| RFC4303 | IP Encapsulating Security Payload (ESP) | PROPOSED STANDARD | - | RFC2406 |  |  | P0 | ESP | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC7296 | Internet Key Exchange Protocol Version 2 (IKEv2) | INTERNET STANDARD | STD79 | RFC5996 |  | RFC7427, RFC7670, RFC8247, RFC8983, RFC9370, RFC9827 | P0 | IKEv2 | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC3947 | Negotiation of NAT-Traversal in the IKE | PROPOSED STANDARD | - |  |  |  | P1 | NAT-T | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC3948 | UDP Encapsulation of IPsec ESP Packets | PROPOSED STANDARD | - |  |  |  | P1 | UDP encap ESP | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC8221 | Cryptographic Algorithm Implementation Requirements and Usage Guidance for Encapsulating Security Payload (ESP) and Authentication Header (AH) | PROPOSED STANDARD | - | RFC7321 |  | RFC9395 | P1 | ESP crypto | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | atualizada pela RFC 9395 |
| RFC8247 | Algorithm Implementation Requirements and Usage Guidance for the Internet Key Exchange Protocol Version 2 (IKEv2) | PROPOSED STANDARD | - | RFC4307 |  | RFC9395 | P1 | IKEv2 crypto | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | atualizada pela RFC 9395 |
| RFC9395 | Deprecation of the Internet Key Exchange Version 1 (IKEv1) Protocol and Obsoleted Algorithms | PROPOSED STANDARD | - |  |  |  | P1 | IKEv1 deprecação | CONDITIONAL | - | sem nova config IKEv1 | - | - | - | NOT_APPLICABLE | - |
| RFC4555 | IKEv2 Mobility and Multihoming Protocol (MOBIKE) | PROPOSED STANDARD | - |  |  |  | P2 | MOBIKE | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC7383 | Internet Key Exchange Protocol Version 2 (IKEv2) Message Fragmentation | PROPOSED STANDARD | - |  |  |  | P2 | IKE fragmentation | CONDITIONAL | - | - | - | - | - | NOT_APPLICABLE | - |
| RFC5280 | Internet X.509 Public Key Infrastructure Certificate and Certificate Revocation List (CRL) Profile | PROPOSED STANDARD | - | RFC3280, RFC4325, RFC4630 |  | RFC6818, RFC8398, RFC8399, RFC9549, RFC9598, RFC9608, RFC9618, RFC9925, RFC10007 | P1 | X.509 | APPLICABLE | - | expiração/revogação | collector parse_easyrsa_index | backend/tests/test_helper.py | - | OBSERVED_ONLY | - |
| OpenVPN | OpenVPN | - | - |  |  |  | P1 | OpenVPN | APPLICABLE | NOT_RFC_STANDARDIZED | documentação oficial do projeto | observação read-only + dry-run (mooo-vpn) | backend/tests/test_api.py | C-VPN-OVPN | OBSERVED_ONLY | - |
| WireGuard | WireGuard | - | - |  |  |  | P2 | WireGuard | CONDITIONAL | NOT_RFC_STANDARDIZED | documentação oficial | - | - | - | NOT_APPLICABLE | - |
