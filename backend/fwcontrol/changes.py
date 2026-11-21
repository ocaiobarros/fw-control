"""Human/technical diff, dependency graph, risk score and management-critical-set lockout analysis."""
from __future__ import annotations

import difflib
import ipaddress
from typing import Dict, List, Optional

from .compiler import render
from .model import COLLECTIONS, SELF_ZONE, ConfigDocument
from .simulator import Packet, simulate

LABELS = {"zones": "zona", "address_objects": "objeto", "address_groups": "grupo de objetos", "services": "serviço",
          "service_groups": "grupo de serviços", "policies": "regra de firewall", "nat": "regra NAT", "routes": "rota",
          "wan_links": "link de Internet", "link_groups": "grupo de links", "vlans": "VLAN", "trunks": "trunk",
          "lan_networks": "rede interna", "bonds": "bond", "probe_sets": "conjunto de probes",
          "quality_profiles": "perfil de qualidade", "sdwan_policies": "política SD-WAN"}


def _key(item):
    return item.get("id") or item.get("dst") or item.get("name")


def human_diff(old: dict, new: dict) -> List[dict]:
    out = []
    for coll in COLLECTIONS:
        a = {_key(x): x for x in old.get(coll, [])}
        b = {_key(x): x for x in new.get(coll, [])}
        for k in b.keys() - a.keys():
            out.append({"op": "+", "collection": coll, "text": f"+ Adicionado {LABELS[coll]} {b[k].get('name') or k}"})
        for k in a.keys() - b.keys():
            out.append({"op": "-", "collection": coll, "text": f"- Removido {LABELS[coll]} {a[k].get('name') or k}"})
        for k in a.keys() & b.keys():
            if a[k] != b[k]:
                fields = sorted(f for f in set(a[k]) | set(b[k]) if a[k].get(f) != b[k].get(f) and f not in ("updated_at", "modified_by"))
                if fields:
                    out.append({"op": "~", "collection": coll, "text": f"~ {LABELS[coll]} {b[k].get('name') or k}: {', '.join(fields)}"})
        ao = [_key(x) for x in old.get(coll, []) if _key(x) in b]
        bo = [_key(x) for x in new.get(coll, []) if _key(x) in a]
        if coll in ("policies", "nat", "sdwan_policies") and ao != bo:
            out.append({"op": "~", "collection": coll, "text": f"~ Ordem de {LABELS[coll]}s alterada",
                        "old_order": [a[k].get("name") for k in ao], "new_order": [b[k].get("name") for k in bo]})
    if old.get("settings") != new.get("settings"):
        out.append({"op": "~", "collection": "settings", "text": "~ Configurações gerais alteradas"})
    return out


def technical_diff(old: ConfigDocument, new: ConfigDocument) -> str:
    def txt(d):
        try:
            return render(d).text.splitlines()
        except (KeyError, ValueError) as e:
            return [f"# render error: {e}"]
    return "\n".join(difflib.unified_diff(txt(old), txt(new), "anterior.nft", "candidato.nft", lineterm=""))


def dependents(doc: ConfigDocument, coll: str, item_id: str) -> List[str]:
    """Who references this item? Deletion is refused while the list is non-empty (dependency graph)."""
    deps = []
    if coll == "zones":
        z = next((x for x in doc.zones if x.id == item_id), None)
        name = z.name if z else None
        for p in doc.policies:
            if name in p.src_zones + p.dst_zones:
                deps.append(f"regra {p.name}")
        for n in doc.nat:
            if name in n.in_zones + n.out_zones + n.hairpin_zones:
                deps.append(f"NAT {n.name}")
        for v in doc.vlans:
            if v.zone == name:
                deps.append(f"VLAN {v.name}")
        for m in doc.settings.management:
            if m.zone == name:
                deps.append("acesso de gerência")
    if coll in ("address_objects", "address_groups"):
        for p in doc.policies:
            if item_id in p.src_addrs + p.dst_addrs:
                deps.append(f"regra {p.name}")
        for n in doc.nat:
            if item_id in n.src_addrs + n.dst_addrs:
                deps.append(f"NAT {n.name}")
        for g in doc.address_groups:
            if item_id in g.members:
                deps.append(f"grupo {g.name}")
        for s in doc.sdwan_policies:
            if item_id in s.src_addrs + s.dst_addrs:
                deps.append(f"política SD-WAN {s.name}")
    if coll in ("services", "service_groups"):
        for p in doc.policies:
            if item_id in p.services:
                deps.append(f"regra {p.name}")
        for n in doc.nat:
            if n.service == item_id:
                deps.append(f"NAT {n.name}")
        for g in doc.service_groups:
            if item_id in g.members:
                deps.append(f"grupo {g.name}")
        for m in doc.settings.management:
            if m.service == item_id:
                deps.append("acesso de gerência")
    if coll == "wan_links":
        for g in doc.link_groups:
            if item_id in g.members:
                deps.append(f"grupo {g.name}")
        for s in doc.sdwan_policies:
            if item_id in [s.specific_link] + s.fallback:
                deps.append(f"política SD-WAN {s.name}")
    if coll == "probe_sets":
        for l in doc.wan_links:
            if l.health_profile == item_id:
                deps.append(f"link {l.name}")
    if coll == "link_groups":
        for s in doc.sdwan_policies:
            if s.group == item_id:
                deps.append(f"política SD-WAN {s.name}")
    return deps


def management_critical_set(doc: ConfigDocument, web_client: Optional[str], ssh_peers: List[str],
                            break_glass: Optional[str] = None) -> List[dict]:
    out = []
    if web_client:
        out.append({"kind": "WEB", "client": web_client})
    for p in ssh_peers:
        out.append({"kind": "SSH", "client": p})
    for m in doc.settings.management:
        out.append({"kind": "CONFIGURED", "zone": m.zone, "service": m.service})
    if break_glass:
        out.append({"kind": "BREAK_GLASS", "network": break_glass})
    return out


def lockout_analysis(doc: ConfigDocument, web_client: Optional[str], ssh_peers: List[str]) -> dict:
    """Simulate the candidate against the management critical set. Loopback clients (SSH tunnel) are
    reported as preserved-by-design (they never cross the filter)."""
    results, preserved, lost = [], 0, 0
    ssh_svc = next((s for s in doc.services if s.protocol == "TCP" and any(r.start <= 22 <= r.end for r in s.ports)), None)

    def check(kind, client, port):
        nonlocal preserved, lost
        try:
            ip = ipaddress.ip_address(client)
        except ValueError:
            results.append({"kind": kind, "client": client, "preserved": None, "via": "cliente sem endereço IP (não avaliável)"})
            return
        if ip.is_loopback:
            results.append({"kind": kind, "client": client, "preserved": True, "via": "loopback (túnel SSH)"})
            preserved += 1
            return
        iface = None
        for ifn, cidrs in doc.settings.interface_addresses.items():
            for c in cidrs:
                if ip in ipaddress.ip_interface(c).network:
                    iface, fw = ifn, str(ipaddress.ip_interface(c).ip)
        if not iface:
            results.append({"kind": kind, "client": client, "preserved": None, "via": "rota desconhecida no candidato"})
            return
        r = simulate(doc, Packet(src=client, dst=fw, proto="TCP", dport=port, in_iface=iface))
        ok = r.final_action in ("ACCEPT", "RATE_LIMIT")
        preserved += ok
        lost += not ok
        results.append({"kind": kind, "client": client, "preserved": ok, "via": f"{iface} → {fw}:{port}",
                        "matched": r.matched_policy_name or "padrão"})

    if web_client:
        check("WEB", web_client, 8743)
    for p in ssh_peers:
        check("SSH", p.rsplit(":", 1)[0].strip("[]"), 22)
    evaluable = [r for r in results if r["preserved"] is not None]
    if evaluable and preserved == 0:
        decision = "BLOCK_APPLY"          # every known management path would be cut
    elif lost:
        decision = "HIGH_RISK"            # at least one path lost, another preserved
    elif not evaluable:
        decision = "UNVERIFIED"           # nothing could be proven either way -> reinforced confirmation
    else:
        decision = "OK"
    return {"decision": decision, "paths": results}


def risk(old: Optional[ConfigDocument], new: ConfigDocument, lock: dict) -> dict:
    reasons, score = [], 0
    hd = human_diff(old.dict() if old else {}, new.dict())
    if any(h["collection"] in ("routes", "wan_links", "link_groups") for h in hd):
        reasons.append("rotas/links WAN alterados"); score += 2
    if any(h["collection"] == "nat" for h in hd):
        reasons.append("NAT alterado"); score += 1
    if any(h["collection"] in ("vlans", "lan_networks", "bonds", "trunks") for h in hd):
        reasons.append("interfaces/VLANs alteradas"); score += 2
    if any(h["collection"] == "policies" for h in hd):
        reasons.append("políticas de firewall alteradas"); score += 1
    if any(p.action == "ACCEPT" and not p.src_zones and not p.dst_zones and not p.services for p in new.policies):
        reasons.append("regra ACCEPT any/any"); score += 2
    if lock["decision"] == "UNVERIFIED":
        reasons.append("caminhos de gerência não verificáveis"); score += 2
    if lock["decision"] == "HIGH_RISK":
        reasons.append("ao menos um caminho de gerência seria perdido"); score += 3
    if lock["decision"] == "BLOCK_APPLY":
        reasons.append("TODOS os caminhos de gerência seriam perdidos"); score += 10
    level = "CRITICAL" if score >= 8 else "HIGH" if score >= 4 else "MEDIUM" if score >= 2 else "LOW"
    return {"level": level, "score": score, "reasons": reasons, "changes": len(hd)}
