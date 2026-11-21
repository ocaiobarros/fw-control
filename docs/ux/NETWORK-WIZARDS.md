# NETWORK-WIZARDS

- **+ Adicionar Link** (8 passos): Interface (auto-descoberta read-only) → Endereçamento (DHCP oculta gateway; STATIC exige trânsito + gateway
  dentro do trânsito; PPPoE mostra nota de credenciais cifradas pelo adapter; blocos roteados adicionais com explicação trânsito ≠ bloco) →
  Provedor/capacidade/custo → MTU/MSS (alerta POTENTIAL_MTU_BLACKHOLE para PPPoE > 1492) → Qualidade (probe set) → SD-WAN (grupos, prioridade, peso)
  → Segurança/NAT → Revisão. Campos idênticos ao modelo `WanLink` do backend.
- **+ VLAN:** pai, VLAN 1–4094 (duplicada no mesmo pai bloqueada), prefixo com detecção de sobreposição mostrando a origem do conflito, MTU ≤ pai, zona, DHCP opcional.
- **+ Rede Interna:** interface/VLAN, zona, IPv4/IPv6, DHCP (aviso de conflito com dhcpd existente), RA (SLAAC/RDNSS sem obrigar DHCPv6), DNS.
- **Bonding:** modos do kernel; aviso de que LACP ≠ multi-WAN.
- Validação inline (zod) espelha o backend; a validação autoritativa é `POST /configs/{id}/network/validate`.
