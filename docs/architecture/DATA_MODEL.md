# Modelo canônico (resumo; fonte: backend/fwcontrol/model.py)

| Entidade | Campos principais |
|---|---|
| Zone | id, name, description, interfaces[], antispoof (OFF/LOOSE/STRICT/POLICY_BASED) |
| AddressObject | id, name, kind (HOST/NETWORK/RANGE/FQDN/ASN/GEO), value(s), family (4/6/ANY) |
| AddressGroup | id, name, members[] (ids) |
| ServiceObject | id, name, protocol (TCP/UDP/ICMP/ICMPV6/PROTO), ports[] (start,end), icmp_types[], proto_number |
| ServiceGroup | id, name, members[] |
| FirewallPolicy | id(uuid), seq, name, enabled, src_zones, dst_zones, src_addrs, dst_addrs, services, schedule, action (ACCEPT/DROP/REJECT/LOG/RATE_LIMIT), rate, log, nat_behavior, qos_class, security_profile, description, tags, owner, created_*/updated_* |
| NatRule | id, seq, kind (SNAT/MASQUERADE/DNAT/PORT_FORWARD/ONE_TO_ONE/REDIRECT), in/out zone, match (src/dst/service), translate_addr, translate_port, hairpin, enabled |
| ConfigVersion | id, state, parent, author, comment, document (JSON), validation, diff, apply_result, timestamps |
| ImportedRule | table, chain, family, hook, priority, handle, source_syntax, canonical, confidence, status, unsupported[], owner |

As regras são avaliadas em ordem de `seq`; a ação final padrão de cada par de zonas é configurável (default DROP).
Política inter-zona = `inet fwcontrol` com cadeias `input`, `forward`, `output` e despacho por vmap de interface→zona.
