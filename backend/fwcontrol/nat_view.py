"""Visão operacional de NAT (somente leitura) a partir do ruleset observado + amostra do conntrack.

Separa:
  inbound   publicações / port-forwards (DNAT, REDIRECT): entrada (iif, destino, porta) → destino interno
  outbound  saída (SNAT, MASQUERADE): redes de origem → interface de saída → endereço traduzido
  structural JUMP/GOTO/RETURN em chains de NAT (só encaminham para outra chain)

Evidência da tradução (`to.source`):
  RULE       lida da própria regra (nftables nativo)
  CONNTRACK  a regra é opaca (ex.: alvo xt do iptables-nft não expõe o destino); o destino EFETIVO foi observado
             nas conexões que casam com a regra (tupla de resposta do conntrack)
  UNKNOWN    opaca e sem conexão observada que case — nunca inventamos o destino

Hairpin: regra de SNAT/MASQUERADE que reescreve a origem de tráfego já DNATado de volta para a rede interna
(`ct status dnat` ou destino = alvo de um DNAT), para que clientes internos alcancem o serviço publicado.
"""
from __future__ import annotations

import ipaddress
from collections import Counter
from typing import Dict, Iterable, List, Optional

INBOUND = {"DNAT", "REDIRECT"}
OUTBOUND = {"SNAT", "MASQUERADE"}
MAX_TARGETS = 8


def _split(vals: Iterable[str]) -> List[str]:
    return [p.strip() for v in vals for p in v.lstrip("!").split(",") if p.strip()]


def _neg(vals: List[str]) -> bool:
    return any(v.startswith("!") for v in vals)


def _ip_in(ip: Optional[str], nets: List[str]) -> bool:
    if not ip:
        return False
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return False
    for n in nets:
        try:
            if a in ipaddress.ip_network(n, strict=False):
                return True
        except ValueError:
            continue
    return False


def _protos(r: dict) -> List[str]:
    return [p for p in (r.get("proto") or "").split(",") if p]


def _flow_matches_in(r: dict, f: dict, iif_nets: Dict[str, List[str]]) -> bool:
    """Conexão (tupla original = antes do DNAT) casa com a regra de entrada? Só campos que a regra declara.
    O conntrack não guarda a interface de entrada: com `iif`, exigimos origem dentro das sub-redes dessas interfaces
    (aproximação conservadora; tráfego vindo da Internet por uma WAN não é atribuído)."""
    if r["family"] == "ip" and f.get("family") != "ipv4" or r["family"] == "ip6" and f.get("family") != "ipv6":
        return False
    ps = _protos(r)
    if ps and f.get("protocol") not in ps:
        return False
    dst, dport = r.get("dst") or [], r.get("dport") or []
    if _neg(dst) or _neg(dport) or _neg(r.get("src") or []):
        return False                                        # negação: não arriscamos atribuir conexões
    if dst and not _ip_in(f.get("dst"), _split(dst)):
        return False
    if dport and str(f.get("dport")) not in _split(dport):
        return False
    if r.get("src") and not _ip_in(f.get("src"), _split(r["src"])):
        return False
    iif = _split(r.get("iif") or [])
    if iif and (_neg(r.get("iif") or []) or not _ip_in(f.get("src"), [n for i in iif for n in iif_nets.get(i, [])])):
        return False
    return bool(dst or dport)                               # regra sem destino nem porta: amplo demais para atribuir


def _translated_dst(f: dict) -> Optional[str]:
    """Destino efetivo após DNAT/REDIRECT (origem da tupla de resposta), ou None se o destino não foi reescrito."""
    rp = f.get("reply") or {}
    if not rp.get("src") or (rp.get("src") == f.get("dst") and rp.get("sport") == f.get("dport")):
        return None
    return f"{rp['src']}:{rp['sport']}" if rp.get("sport") else rp["src"]


def _translated_src(f: dict) -> Optional[str]:
    rp = f.get("reply") or {}
    if not rp.get("dst") or rp.get("dst") == f.get("src"):
        return None                                         # origem não foi reescrita
    return rp["dst"]


def _iface_addrs(addresses):
    """(ifname → IPv4 locais, ifname → sub-redes IPv4/IPv6)"""
    ips: Dict[str, List[str]] = {}
    nets: Dict[str, List[str]] = {}
    for i in addresses or []:
        if not isinstance(i, dict):
            continue
        name = i.get("ifname", "?")
        ips[name] = [a["local"] for a in i.get("addr_info", []) if a.get("family") == "inet" and a.get("local")]
        nets[name] = [str(ipaddress.ip_interface(f"{a['local']}/{a['prefixlen']}").network)
                      for a in i.get("addr_info", []) if a.get("local") and a.get("prefixlen") is not None and a.get("scope") != "host"]
    return ips, nets


def build(rules: List[dict], conntrack: Optional[List[dict]], addresses=None) -> dict:
    nat_rules = [r for r in rules if r.get("kind") == "nat"]
    flows = conntrack if isinstance(conntrack, list) else None
    addrs, iif_nets = _iface_addrs(addresses)
    inbound, outbound, structural = [], [], []

    for r in nat_rules:
        act = (r.get("nat") or {}).get("type") or r.get("action")
        opaque_kind = next((u.split()[2] for u in r.get("unsupported") or [] if u.startswith("xt target ")), None)
        kind = act if act in INBOUND | OUTBOUND else (opaque_kind if opaque_kind in INBOUND | OUTBOUND else act)
        base = {"id": r["id"], "family": r["family"], "table": r["table"], "chain": r["chain"], "hook": r.get("hook"),
                "order": r["order"], "handle": r.get("handle"), "kind": kind, "opaque": r.get("status") == "OPAQUE_UNMANAGED",
                "owner": r.get("owner"), "manager": r.get("manager"), "proto": r.get("proto"),
                "packets": r.get("packets"), "bytes": r.get("bytes"), "counter_present": r.get("counter_present"),
                "comment": r.get("comment"), "other": r.get("other") or [], "unsupported": r.get("unsupported") or []}
        n = r.get("nat") or {}

        if kind in INBOUND:
            entry = {"iif": _split(r.get("iif") or []), "dst": _split(r.get("dst") or []), "dport": _split(r.get("dport") or []),
                     "src": _split(r.get("src") or [])}
            matched = [f for f in flows if _flow_matches_in(r, f, iif_nets)] if flows is not None else None
            targets = Counter(t for t in (_translated_dst(f) for f in matched or []) if t)
            if n.get("to_addr") or n.get("to_port"):
                to = {"addr": n.get("to_addr"), "port": n.get("to_port"), "source": "RULE"}
                if kind == "REDIRECT":
                    to["addr"] = "este firewall"
            elif targets:
                top = targets.most_common(1)[0][0]
                a, _, p = top.rpartition(":") if ":" in top else (top, "", "")
                to = {"addr": a, "port": p or None, "source": "CONNTRACK"}
            else:
                to = {"addr": None, "port": None, "source": "UNKNOWN"}
            translated = sum(targets.values())
            # conexões que casam mas não foram traduzidas: podem ser anteriores à regra (NAT é decidido no 1º pacote)
            inbound.append({**base, "entry": entry, "to": to, "observed_flows": None if matched is None else len(matched),
                            "translated_flows": None if matched is None else translated,
                            "observed_targets": [{"to": t, "flows": c} for t, c in targets.most_common(MAX_TARGETS)],
                            "hairpin_by": []})
        elif kind in OUTBOUND:
            src = _split(r.get("src") or [])
            oif = _split(r.get("oif") or [])
            if n.get("to_addr"):
                to = {"addr": n["to_addr"], "port": n.get("to_port"), "source": "RULE"}
            elif kind == "MASQUERADE":
                ips = [ip for i in oif for ip in addrs.get(i, [])]
                to = {"addr": ", ".join(ips) if ips else None, "port": None,
                      "source": "INTERFACE" if ips else ("UNKNOWN" if oif else "DYNAMIC")}
            else:
                to = {"addr": None, "port": None, "source": "UNKNOWN"}
            matched = None
            if flows is not None and src and not _neg(r.get("src") or []):
                matched = [f for f in flows if _ip_in(f.get("src"), src) and _translated_src(f)
                           and (not r.get("dst") or _ip_in(f.get("dst"), _split(r["dst"])))]
            hairpin = any(o.lower().startswith("ct") and "dnat" in o.lower() for o in base["other"])   # ct status dnat
            outbound.append({**base, "src": src, "dst": _split(r.get("dst") or []), "dport": _split(r.get("dport") or []),
                             "oif": oif, "to": to, "observed_flows": None if matched is None else len(matched),
                             "observed_translated": sorted({_translated_src(f) for f in matched or []})[:MAX_TARGETS],
                             "hairpin": hairpin, "hairpin_for": []})
        else:
            structural.append({**base, "action": r.get("action"), "target": r.get("target")})

    # hairpin: SNAT/MASQ de tráfego DNATado cujo destino = alvo de um DNAT publicado
    for o_ in outbound:
        if not o_["hairpin"]:
            continue
        for i in inbound:
            if i["to"]["addr"] and i["to"]["addr"] in o_["dst"] and (not o_["dport"] or not i["to"]["port"] or i["to"]["port"] in o_["dport"]):
                o_["hairpin_for"].append(i["id"])
                i["hairpin_by"].append(o_["id"])

    sessions = None
    if flows is not None:
        by = Counter()
        for f in flows:
            rp = f.get("reply") or {}
            if not rp:
                continue
            d = rp.get("src") != f.get("dst") or rp.get("sport") != f.get("dport")
            s = rp.get("dst") != f.get("src") or rp.get("dport") != f.get("sport")
            by["DNAT" if d else "SNAT" if s else "NONE"] += 1
            if d and s:
                by["BOTH"] += 1
        sessions = {"sampled": len(flows), "snat": by["SNAT"], "dnat": by["DNAT"], "both": by["BOTH"], "none": by["NONE"]}

    kinds = Counter(x["kind"] for x in inbound + outbound)
    summary = {"total": len(nat_rules), "inbound": len(inbound), "outbound": len(outbound), "structural": len(structural),
               "dnat": kinds["DNAT"], "redirect": kinds["REDIRECT"], "snat": kinds["SNAT"], "masquerade": kinds["MASQUERADE"],
               "opaque": sum(1 for r in nat_rules if r.get("status") == "OPAQUE_UNMANAGED"),
               "unknown_target": sum(1 for i in inbound if i["to"]["source"] == "UNKNOWN"),
               "hairpin": sum(1 for o_ in outbound if o_["hairpin"])}
    return {"summary": summary, "inbound": inbound, "outbound": outbound, "structural": structural, "sessions": sessions}
