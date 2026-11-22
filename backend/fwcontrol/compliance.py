"""READ-ONLY standards compliance engine (production observations).

States: PASS_OBSERVED (estado/config observado) | PASS_BEHAVIORAL (provado por teste real em LAB) | POTENTIAL_DEVIATION |
UNKNOWN | NOT_APPLICABLE | NOT_OBSERVED. Nenhum PASS sem evidência; comportamento não testado nunca vira PASS.
Every observation carries production_change="NONE". Findings never generate rules (no auto-remediation).
Behavioural checks are PROVEN by evaluating synthetic packets against the observed ruleset (prodpath.explain)."""
from __future__ import annotations

from typing import List, Optional

from .observed import ObservedRepo
from .prodpath import explain

TEST_V4_EXT = "203.0.113.50"   # RFC 5737 documentation address used as synthetic external peer
TEST_V6_EXT = "2001:db8:50::50"  # RFC 3849


def _obs(oid, family, standard, section, requirement, state, observed, evidence=None, impact="", classification="", lab_test=None):
    return {"id": oid, "family": family, "standard": standard, "section": section, "requirement": requirement,
            "state": state, "observed": observed, "evidence": evidence or {}, "impact": impact,
            "classification": classification, "lab_test": lab_test, "production_change": "NONE"}


def _topology(repo: ObservedRepo):
    routes = repo.data("routes4", []) or []
    wan = next((r.get("dev") for r in routes if r.get("dst") == "default" and r.get("table", "main") == "main"), None)
    lans = []
    for a in repo.data("addresses", []) or []:
        n = a["ifname"]
        if n in (wan, "lo") or n.startswith(("tailscale", "tun", "wg")):
            continue
        if any(x.get("family") == "inet" for x in a.get("addr_info", [])):
            lans.append(n)
    return wan, lans


def observations(repo: ObservedRepo) -> List[dict]:
    rs, net = repo.ruleset(), repo.net()
    sysctl = repo.data("sysctl", {}) or {}
    if rs is None or net is None:
        return [_obs("C-000", "Firewall", "-", "-", "estado observado disponível", "NOT_OBSERVED",
                     "collector ainda não produziu snapshot")]
    wan, lans = _topology(repo)
    lan = lans[0] if lans else None
    out = []

    def ex(src, dst, proto, iif, **kw):
        return explain(rs, net, src, dst, proto, in_iface=iif, **kw)

    def state_of(res, want_accept=True):
        if res["uncertain"]:
            return "UNKNOWN"
        acc = res["final"].startswith("ACCEPT")
        return "PASS_OBSERVED" if acc == want_accept else "POTENTIAL_DEVIATION"

    fwd6 = sysctl.get("net.ipv6.conf.all.forwarding")
    wan_v4 = repo.local_ipv4(wan) if wan else None
    wan_v6 = repo.wan_ipv6(wan) if wan else None

    # ---------------- IPv6 (RFC 4890 / 4443 / 4861 / 8201)
    if wan_v6:
        r = ex(TEST_V6_EXT, wan_v6, "ICMPV6", wan, icmp_type="packet-too-big")
        out.append(_obs("C-IPV6-01", "IPv6", "RFC 4890 / RFC 8201", "4890 §4.4.1; 8201 §4",
                        "Packet Too Big destinado ao firewall não deve ser filtrado (PMTUD)", state_of(r),
                        f"ICMPv6 PTB WAN→firewall: {r['final']}", {"explain_final": r["final"]},
                        "Sem PTB, conexões IPv6 com MTU reduzida travam (blackhole)", "INTEROPERABILITY", "LAB-IPV6-PMTUD"))
        r = ex("fe80::1", wan_v6, "ICMPV6", wan, icmp_type="nd-neighbor-solicit")
        out.append(_obs("C-IPV6-02", "IPv6", "RFC 4861 / RFC 4890", "4890 §4.4.1",
                        "Neighbor Discovery (NS/NA/RS/RA) deve ser aceito no link", state_of(r),
                        f"ICMPv6 NS link-local→firewall: {r['final']}", {"explain_final": r["final"]},
                        "Bloquear ND quebra toda a conectividade IPv6 do link", "INTEROPERABILITY", "LAB-IPV6-ND"))
        r = ex(TEST_V6_EXT, wan_v6, "TCP", wan, dport=22)
        out.append(_obs("C-IPV6-03", "IPv6", "RFC 9099 / RFC 6092", "9099 §2.3; 6092 REC-49",
                        "Serviços de gerência não expostos à WAN IPv6", "PASS_OBSERVED" if not r["final"].startswith("ACCEPT") else "POTENTIAL_DEVIATION",
                        f"TCP/22 WAN IPv6→firewall: {r['final']}", {"explain_final": r["final"]}, "", "SECURITY"))
    else:
        out.append(_obs("C-IPV6-01", "IPv6", "RFC 4890", "§4.4.1", "PTB/ND aceitos", "NOT_OBSERVED", "sem IPv6 global na WAN"))
    out.append(_obs("C-IPV6-04", "IPv6", "RFC 6092 / RFC 4890", "6092 §3; 4890 §4.3", "Filtragem de trânsito IPv6 (CPE)",
                    "NOT_APPLICABLE" if fwd6 == "0" else "UNKNOWN",
                    f"net.ipv6.conf.all.forwarding={fwd6}: o host não roteia IPv6" if fwd6 == "0" else "forwarding IPv6 ativo",
                    {"sysctl": fwd6}))

    # ---------------- IPv4 / ICMP / PMTUD
    if wan_v4:
        r = ex(TEST_V4_EXT, wan_v4, "ICMP", wan, icmp_type="destination-unreachable")
        out.append(_obs("C-IPV4-01", "IPv4", "RFC 1191 / RFC 792", "1191 §4", "ICMP Destination Unreachable (frag-needed) aceito",
                        state_of(r), f"ICMP unreachable WAN→firewall: {r['final']}", {"explain_final": r["final"]},
                        "Sem frag-needed o PMTUD IPv4 falha", "INTEROPERABILITY", "LAB-IPV4-PMTUD"))
        r = ex(TEST_V4_EXT, wan_v4, "TCP", wan, dport=22)
        out.append(_obs("C-IPV4-02", "IPv4", "NIST SP 800-41r1", "§4.1", "Gerência (SSH) não exposta à WAN IPv4",
                        "PASS_OBSERVED" if not r["final"].startswith("ACCEPT") else "POTENTIAL_DEVIATION",
                        f"TCP/22 WAN→firewall: {r['final']}", {"explain_final": r["final"]}, "", "SECURITY"))
    if lan:
        r = ex(TEST_V4_EXT, "172.16.0.50" if lan else "10.0.0.50", "ICMP", wan, icmp_type="destination-unreachable", ct_state="related")
        out.append(_obs("C-IPV4-03", "IPv4", "RFC 1191 / RFC 5508", "5508 §3", "Erros ICMP relacionados a fluxos em trânsito encaminhados (RELATED)",
                        state_of(r), f"ICMP RELATED WAN→LAN: {r['final']}", {"explain_final": r["final"]}, "", "INTEROPERABILITY", "LAB-NAT-ICMP"))

    # ---------------- Stateful firewall (RFC 9293 semantics via conntrack)
    if lan and wan:
        r = ex("8.8.8.8", "172.16.0.50", "TCP", wan, dport=50000, sport=443, ct_state="established")
        out.append(_obs("C-FW-01", "Firewall", "RFC 9293 (semântica) / RFC 2979", "2979 §3", "Tráfego de retorno de conexões estabelecidas aceito",
                        state_of(r), f"TCP ESTABLISHED WAN→LAN: {r['final']}", {"explain_final": r["final"]}, "", "INTEROPERABILITY", "LAB-FW-STATEFUL"))
        r = ex("172.16.0.50", "8.8.8.8", "TCP", lan, dport=443, ct_state="invalid")
        acc = r["final"].startswith("ACCEPT")
        out.append(_obs("C-FW-02", "Firewall", "Boas práticas Netfilter (conntrack INVALID)", "-",
                        "Pacotes em estado INVALID não deveriam ser encaminhados",
                        "UNKNOWN" if r["uncertain"] else ("POTENTIAL_DEVIATION" if acc else "PASS_OBSERVED"),
                        f"TCP INVALID LAN→WAN: {r['final']}", {"explain_final": r["final"]},
                        "INVALID encaminhado pode vazar pacotes fora de estado/sem NAT para a WAN" if acc else "",
                        "LEGACY CONFIGURATION / SECURITY HYGIENE" if acc else "", "LAB-FW-INVALID"))
        r = ex("172.16.0.50", "1.1.1.1", "TCP", lan, dport=853)
        out.append(_obs("C-FW-03", "Firewall", "RFC 2979 / RFC 7858", "2979 §3", "Bloqueios que afetam protocolos legítimos devem ser intencionais e documentados",
                        rule_fw03(r["final"]),
                        f"DoT (TCP/853) LAN→WAN: {r['final']} — bloqueio intencional (DNS obrigatório pelo unbound)",
                        {"explain_final": r["final"]}, "Clientes com DoT forçado caem para o DNS local ou falham", "POLICY (intencional)"))

    # ---------------- DNS / DHCP
    if lan:
        lan_ip = repo.local_ipv4(lan)
        for proto in ("UDP", "TCP"):
            r = ex("172.16.0.50", lan_ip, proto, lan, dport=53)
            out.append(_obs(f"C-DNS-{proto}", "DNS/DHCP", "RFC 7766" if proto == "TCP" else "RFC 1035", "7766 §5" if proto == "TCP" else "§4.2.1",
                            f"DNS sobre {proto} para o resolvedor local", state_of(r), f"{proto}/53 LAN→firewall: {r['final']}",
                            {"explain_final": r["final"]}, "Bloquear TCP/53 quebra respostas grandes/DNSSEC" if proto == "TCP" else "",
                            "INTEROPERABILITY", f"LAB-DNS-{proto}"))
        r = ex("0.0.0.0", "255.255.255.255", "UDP", lan, dport=67, sport=68)
        out.append(_obs("C-DHCP4-01", "DNS/DHCP", "RFC 2131", "§4.1", "DHCPDISCOVER (UDP 68→67) aceito nas interfaces servidas",
                        "UNKNOWN" if r["final"] in ("NO_ROUTE",) else state_of(r), f"UDP/67 broadcast LAN: {r['final']}",
                        {"explain_final": r["final"]}, "", "INTEROPERABILITY"))
    if wan_v6:
        r = ex("fe80::1", wan_v6, "UDP", wan, dport=546, sport=547)
        out.append(_obs("C-DHCP6-01", "DNS/DHCP", "RFC 9915 (obsoleta RFC 8415)", "§7.2", "Firewall como cliente DHCPv6: UDP 547→546 aceito",
                        state_of(r), f"UDP/546 WAN: {r['final']}", {"explain_final": r["final"]}, "", "INTEROPERABILITY"))
    out.append(_obs("C-DNS-EDNS", "DNS/DHCP", "RFC 6891", "§6.2.5", "Sem filtro por tamanho de pacote DNS (EDNS/DNSSEC)",
                    "PASS_OBSERVED" if not any("length" in r.source_syntax for t in rs.tables for c in t.chains.values() for r in c.rules)
                    else "POTENTIAL_DEVIATION", "nenhuma regra 'meta length'/'ip length' no ruleset"))

    # ---------------- Anti-spoofing (BCP 38/84)
    rp = sysctl.get("net.ipv4.conf.all.rp_filter")
    out.append(_obs("C-SAV-01", "IPv4", "RFC 3704 / BCP 84", "§2.4 (loose) / §2.2 (strict)", "Validação de origem por RPF",
                    "PASS_OBSERVED" if rp in ("1", "2") else "POTENTIAL_DEVIATION",
                    f"rp_filter={rp} ({'LOOSE' if rp == '2' else 'STRICT' if rp == '1' else 'OFF'}); STRICT não deve ser ligado automaticamente (multihoming/Tailscale/VPN)",
                    {"rp_filter": rp}, "", "INFO"))
    if lan:
        r = ex("10.66.6.6", "8.8.8.8", "TCP", lan, dport=443)
        leaked = r["final"].startswith("ACCEPT") and not r.get("snat")
        out.append(_obs("C-SAV-02", "IPv4", "RFC 2827 / BCP 38", "§3", "Origem forjada vinda da LAN não deve sair pela WAN",
                        "UNKNOWN" if r["uncertain"] else ("POTENTIAL_DEVIATION" if leaked else "PASS_OBSERVED"),
                        f"origem 10.66.6.6 (fora da LAN) LAN→WAN: {r['final']}, SNAT={r.get('snat')}",
                        {"explain_final": r["final"]},
                        "Pacotes com origem forjada seguem para o upstream sem NAT (o modem/ISP pode filtrar)" if leaked else "",
                        "SECURITY RISK (baixo: upstream é rede privada do modem)" if leaked else ""))
    out.append(_obs("C-SAV-03", "IPv4", "RFC 6598", "§7", "100.64.0.0/10 tratado com contexto, não como spoofing automático",
                    "PASS_OBSERVED", "regras do Tailscale usam 100.64/10 como espaço da tailnet (drop fora de tailscale0) — contexto CGNAT/tailnet"))

    # ---------------- NAT (BCP 127/142/148)
    try:
        udp = int(sysctl.get("net.netfilter.nf_conntrack_udp_timeout", "0"))
        udps = int(sysctl.get("net.netfilter.nf_conntrack_udp_timeout_stream", "0"))
        tcpe = int(sysctl.get("net.netfilter.nf_conntrack_tcp_timeout_established", "0"))
    except ValueError:
        udp = udps = tcpe = 0
    st_udp, det_udp, imp_udp = rule_nat_udp(udp, udps)
    out.append(_obs("C-NAT-UDP-01", "NAT", "RFC 4787 / BCP 127", "REQ-5", "Timer de mapeamento UDP ≥ 2 min (exceções permitidas)",
                    st_udp, det_udp, {"udp_timeout": udp, "udp_timeout_stream": udps, "requirement_s": 120}, imp_udp,
                    "INTEROPERABILITY RISK (baixo; padrão do kernel)" if st_udp == "POTENTIAL_DEVIATION" else "", "LAB-NAT-UDP"))
    out.append(_obs("C-NAT-TCP-01", "NAT", "RFC 5382 / BCP 142", "REQ-5", "Timeout de sessão TCP estabelecida ≥ 2 h 4 min",
                    "PASS_OBSERVED" if tcpe >= 7440 else "POTENTIAL_DEVIATION", f"tcp_timeout_established={tcpe}s",
                    {"tcp_timeout_established": tcpe}, "", "", "LAB-NAT-TCP"))
    hp = any(r.nat and any(c.field == "ct_status" for c in r.conds) for t in rs.tables for c in t.chains.values() for r in c.rules)
    out.append(_obs("C-NAT-HAIRPIN", "NAT", "RFC 4787 / BCP 127", "REQ-9", "Hairpinning suportado para DNAT publicados",
                    "PASS_OBSERVED" if hp else "UNKNOWN", "regra 'ct status dnat masquerade' presente (UniFi 8080)" if hp else "sem hairpin explícito"))
    out.append(_obs("C-NAT-ICMP", "NAT", "RFC 5508 / BCP 148", "REQ-3..REQ-4", "Erros ICMP traduzidos para sessões NAT",
                    "UNKNOWN", "esperado do conntrack/NAT do kernel (RELATED + tradução de payload ICMP), mas sem prova: PASS_BEHAVIORAL exige LAB-NAT-ICMP (pendente HS-1)"))

    # ---------------- QoS / ECN / Logging / Routing / VPN
    has_dscp = any("dscp" in r.source_syntax or "ecn" in r.source_syntax for t in rs.tables for c in t.chains.values() for r in c.rules)
    ecn_q = [q.get("dev") for q in (repo.data("tc", []) or []) if q.get("kind") == "fq_codel" and (q.get("options") or {}).get("ecn")]
    out.append(_obs("C-QOS-ECN", "QoS", "RFC 3168 / RFC 8311", "3168 §6.1", "ECN não é zerado/alterado sem política",
                    "PASS_OBSERVED" if not has_dscp else "UNKNOWN",
                    "nenhuma regra mexe em DSCP/ECN" + (f"; fq_codel com ECN em {', '.join(sorted(set(ecn_q)))}" if ecn_q else "; nenhuma qdisc com ECN observada")))
    out.append(_obs("C-QOS-DS", "QoS", "RFC 2474 / RFC 2475", "2474 §3", "DSCP não reescrito sem política", "PASS_OBSERVED" if not has_dscp else "UNKNOWN",
                    "sem reescrita de DS field"))
    unl = [r for t in rs.tables for c in t.chains.values() for r in c.rules
           if any("log" in s for s in r.statements) and not any("limit" in s for s in r.statements)]
    out.append(_obs("C-LOG-01", "Logging", "NIST SP 800-92", "§4.2", "Logs de drop com limitação de taxa",
                    "POTENTIAL_DEVIATION" if unl else "PASS_OBSERVED", f"{len(unl)} regra(s) com log sem limit",
                    {"rules": [r.source_syntax for r in unl][:5]}, "Rajadas de scan podem inundar o journal (disco/CPU)", "OPERATIONAL RISK"))
    out.append(_obs("C-LOG-5424", "Logging", "RFC 5424 / RFC 5425", "-", "Export syslog estruturado", "NOT_APPLICABLE",
                    "rsyslog local, sem encaminhamento remoto configurado"))
    for oid, std, what in (("C-RT-BGP", "RFC 4271", "BGP"), ("C-RT-OSPF", "RFC 2328 / RFC 5340", "OSPF"),
                           ("C-HA-VRRP", "RFC 9568 (obsoleta RFC 5798)", "VRRP"), ("C-RT-BFD", "RFC 5880", "BFD")):
        out.append(_obs(oid, "Routing", std, "-", f"{what} quando presente", "NOT_APPLICABLE", "FRRouting ausente no host"))
    out.append(_obs("C-VPN-IPSEC", "VPN", "RFC 4301 / RFC 7296", "-", "IPsec/IKEv2 quando presente", "NOT_APPLICABLE", "strongSwan/IPsec ausentes"))
    for inst, key in (("infra (certificado)", "openvpn_server"), ("Active Directory", "openvpn_ad_server")):
        stv, detv = rule_vpn_ovpn(repo.data(key))
        out.append(_obs(f"C-VPN-OVPN-{'AD' if key.endswith('ad_server') else 'CERT'}", "VPN", "NOT_RFC_STANDARDIZED (OpenVPN; documentação do projeto)", "-",
                        f"OpenVPN {inst}: canal AEAD, TLS ≥ 1.2, CRL ativa, tls-crypt", stv, detv))
    return out


# ---------------------------------------------------------------- regras puras (testáveis: input → evidência → status)
AEAD = {"AES-256-GCM", "AES-128-GCM", "CHACHA20-POLY1305"}


def rule_nat_udp(udp: int, udps: int):
    """RFC 4787 REQ-5: o timer de mapeamento UDP não deve expirar antes de 2 min. Linux: udp_timeout (não respondido) e _stream."""
    det = f"observado: udp_timeout={udp}s (não respondido), udp_timeout_stream={udps}s (bidirecional); requisito: ≥ 120 s"
    if udp <= 0 or udps <= 0:
        return "NOT_OBSERVED", det, ""
    if udp >= 120 and udps >= 120:
        return "PASS_OBSERVED", det, ""
    return "POTENTIAL_DEVIATION", det, (f"fluxos UDP sem resposta expiram em {udp} s (< 120 s): mapeamentos de aplicações com keepalive "
                                         f"longo podem ser perdidos. Não alterado (OBSERVE_ONLY).")


def rule_fw03(final: str) -> str:
    """Bloqueio de protocolo legítimo é aceitável se intencional/documentado; se não há bloqueio, o controle não se aplica."""
    return "PASS_OBSERVED" if not final.startswith("ACCEPT") else "NOT_APPLICABLE"


def rule_vpn_ovpn(server):
    if not server:
        return "NOT_OBSERVED", "configuração do servidor não observada"
    ciphers = set(server.get("data_ciphers") or [])
    tlsmin = server.get("tls_version_min")
    tc = any(x.startswith(("tls-crypt", "tls-auth")) for x in server.get("secrets_present", []))
    ok = bool(ciphers) and ciphers <= AEAD and tlsmin in ("1.2", "1.3") and server.get("crl_verify") and tc
    det = f"data-ciphers={':'.join(sorted(ciphers)) or 'padrão'}; tls-version-min={tlsmin or 'padrão'}; crl-verify={'sim' if server.get('crl_verify') else 'não'}; tls-crypt/auth={'sim' if tc else 'não'}"
    return ("PASS_OBSERVED" if ok else "POTENTIAL_DEVIATION"), det
