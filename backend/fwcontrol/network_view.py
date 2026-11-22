"""Inferência de zonas, links WAN e redes internas a partir do estado OBSERVADO (somente leitura).

Toda zona é INFERRED e carrega a evidência usada (rota default, endereço privado, tipo tun, tailscale0, VLAN, script legado).
Nada aqui existe "no kernel" como zona: é o modelo do produto sobre fatos observados.
"""
from __future__ import annotations

import ipaddress
import re
from typing import Any, Dict, List, Optional


def _net(cidr: str) -> Optional[ipaddress.IPv4Network]:
    try:
        return ipaddress.ip_interface(cidr).network if ":" not in cidr else None
    except ValueError:
        return None


def parse_link_watch(text: Optional[str]) -> Dict[str, Any]:
    """Lê (sem executar) o script legado de failover: interfaces e tabelas referenciadas + descrição do cabeçalho."""
    if text is None:
        return {"present": False}
    ifaces = sorted(set(re.findall(r"\b(enp\w+|eth\d+|wan\d|ens\w+)\b", text)))
    tables = sorted(set(re.findall(r"\btable\s+(\d{2,3})\b", text)) | set(re.findall(r"\b(10[0-9])\b", text[:3000])))
    header = [l.lstrip("# ").rstrip() for l in text.splitlines()[:16] if l.startswith("#") and not l.startswith("#!") and len(l.strip("#─ ")) > 3][:6]
    return {"present": True, "interfaces": ifaces, "tables": tables, "summary": header}


def parse_listeners(text: Optional[str]) -> List[Dict[str, Any]]:
    """`ss -Hlun`: endereço:porta locais em escuta (UDP). Sem nome de processo (não coletado)."""
    out = []
    for l in (text or "").splitlines():
        f = l.split()
        if len(f) >= 4:
            local = f[3]
            addr, _, port = local.rpartition(":")
            out.append({"addr": addr.strip("[]").split("%")[0], "port": int(port) if port.isdigit() else None})
    return out


def build(interfaces: List[dict], routes: List[dict], rules: List[dict], listeners: Optional[List[dict]], services: Dict[str, str],
          link_watch: Dict[str, Any], cron_refs: Optional[List[str]], daemons: Optional[List[dict]] = None) -> Dict[str, Any]:
    main = [r for r in routes if str(r.get("table", "main")) == "main"]
    default_devs = {r.get("dev"): r for r in main if r.get("dst") == "default" and r.get("gateway") and ":" not in r.get("gateway", "")}
    dhcp_devs = {r.get("dev") for r in main if r.get("protocol") == "dhcp"}
    lw_ifaces = set(link_watch.get("interfaces") or [])
    redirects53 = [r for r in rules if r.get("action") == "REDIRECT" and any("53" in p.split(",") for p in r.get("dport", []))]
    intercepted = {n for r in redirects53 for x in r.get("iif", []) for n in x.lstrip("!").split(",")}
    dns_addrs = {l["addr"] for l in (listeners or []) if l["port"] == 53}
    dhcp_listen = [l["addr"] for l in (listeners or []) if l["port"] == 67]
    dhcp_proc = next((x["name"] for x in (daemons or []) if "DHCP" in x["role"]), None)

    zones: Dict[str, Dict[str, Any]] = {}
    wans, lans = [], []

    def add(zone, iface, why):
        z = zones.setdefault(zone, {"name": zone, "interfaces": [], "prefixes": [], "evidence": [], "inferred": True})
        if iface["name"] not in z["interfaces"]:
            z["interfaces"].append(iface["name"])
        z["prefixes"] += [str(_net(a)) for a in iface.get("ipv4", []) if _net(a)]
        z["evidence"].append(f"{iface['name']}: {why}")

    for i in interfaces:
        n = i["name"]
        if n == "lo":
            continue
        flags = i.get("flags") or []
        up, carrier = "UP" in flags, "LOWER_UP" in flags
        v4 = i.get("ipv4") or []
        private = [a for a in v4 if _net(a) and _net(a).is_private]
        if n.startswith("tailscale"):
            add("TAILSCALE", i, "interface do tailscaled")
            continue
        if n.startswith(("tun", "tap")) or i.get("kind") == "tun":
            add("VPN", i, "interface tun (OpenVPN)")
            continue
        if n in default_devs:
            add("WAN", i, f"rota default via {default_devs[n].get('gateway')}")
        elif n in lw_ifaces and not v4:
            add("WAN", i, "referenciada pelo script legado link-watch (failover WAN), sem endereço")
        elif i.get("vlan_id") is not None:
            add(f"VLAN{i['vlan_id']}", i, f"VLAN {i['vlan_id']} sobre {i.get('parent') or '?'} com prefixo privado")
        elif private:
            add("LAN", i, "endereço privado (RFC 1918) sem rota default")
        else:
            add("UNKNOWN", i, "sem endereço e sem evidência de papel")
        is_wan = n in default_devs or (n in lw_ifaces and not v4)
        if is_wan:
            gw = default_devs.get(n, {}).get("gateway")
            reason = None
            if not up:
                reason = "administratively down"
            elif not carrier:
                reason = "carrier down (sem link físico/peer)"
            wans.append({"interface": n, "admin_up": up, "carrier": carrier, "status": "UP" if up and carrier else "DOWN", "down_reason": reason,
                         "addresses": v4, "gateway": gw, "default_route": n in default_devs,
                         "address_source": "DHCP" if n in dhcp_devs else ("static" if v4 else "none"),
                         "mtu": i.get("mtu"), "metric": default_devs.get(n, {}).get("metric"),
                         "legacy_link_watch": n in lw_ifaces})
        else:
            for a in v4:
                net = _net(a)
                if not net or not net.is_private:
                    continue
                local = a.split("/")[0]
                zone = "VPN" if n.startswith("tun") else (f"VLAN{i['vlan_id']}" if i.get("vlan_id") is not None else "LAN")
                lans.append({"interface": n, "cidr": str(net), "gateway_local": local, "zone": zone, "vlan_id": i.get("vlan_id"),
                             "dns_provider": ("unbound" if services.get("unbound.service") == "active" else "processo não identificado")
                                              if local in dns_addrs or "0.0.0.0" in dns_addrs else None,
                             "dns_listening": local in dns_addrs, "dns_intercepted": n in intercepted,
                             "dhcp_listening": bool(dhcp_listen), "dhcp_scope": (f"{dhcp_proc} em 0.0.0.0:67 (escopo por segmento não observado)" if dhcp_proc else "0.0.0.0:67 (escopo por segmento não observado)") if "0.0.0.0" in dhcp_listen
                             else (", ".join(dhcp_listen) or None)})
    for i in interfaces:   # redes de túnel também são internas
        if (i["name"].startswith("tun")) and i.get("ipv4"):
            for a in i["ipv4"]:
                net = _net(a)
                if net and not any(l["cidr"] == str(net) for l in lans):
                    lans.append({"interface": i["name"], "cidr": str(net), "gateway_local": a.split("/")[0], "zone": "VPN", "vlan_id": None,
                                 "dns_provider": None, "dns_listening": a.split("/")[0] in dns_addrs, "dns_intercepted": i["name"] in intercepted,
                                 "dhcp_listening": False, "dhcp_scope": "pool do OpenVPN (não DHCP)"})
    for z in zones.values():
        z["prefixes"] = sorted(set(z["prefixes"]))
    unassigned = []
    for i in interfaces:
        if i["name"] in (zones.get("UNKNOWN", {}).get("interfaces") or []):
            fl = i.get("flags") or []
            up, carrier = "UP" in fl, "LOWER_UP" in fl
            unassigned.append({"interface": i["name"], "admin_up": up, "carrier": carrier, "status": "UP" if up and carrier else "DOWN",
                               "down_reason": None if up and carrier else ("administratively down" if not up else "carrier down (sem link físico/peer)"),
                               "mtu": i.get("mtu"), "addresses": i.get("ipv4") or []})
    lw = {**link_watch, "unit_state": services.get("link-watch-inframais.service"), "scheduled": bool(cron_refs), "cron_refs": cron_refs or []}
    if lw.get("present"):
        lw["status"] = "active" if lw["unit_state"] == "active" else "dormant (instalado, não agendado e unit inativa)" if not cron_refs else "agendado via cron"
    return {"zones": sorted(zones.values(), key=lambda z: ["WAN", "LAN"].index(z["name"]) if z["name"] in ("WAN", "LAN") else 5),
            "wans": wans, "unassigned": unassigned, "internal": lans, "link_watch": lw,
            "dns_interception": [{"interfaces": r.get("iif", []), "proto": r.get("proto"), "rule": f"{r.get('table')}/{r.get('chain')} #{r.get('order')}",
                                  "to": "resolver local (REDIRECT :53)"} for r in redirects53],
            "dhcp": _dhcp(dhcp_listen, daemons), "daemons": daemons}


def _dhcp(listen, daemons):
    d = [x for x in (daemons or []) if "DHCP" in x["role"]]
    if not d:
        return {"listening": listen, "process": None, "unit": None,
                "note": "escuta UDP/67 observada; nenhum processo DHCP conhecido identificado" if listen else "nenhum servidor DHCP observado"}
    x = d[0]
    cf = None
    parts = x["cmdline"].split()
    if "-cf" in parts and parts.index("-cf") + 1 < len(parts):
        cf = parts[parts.index("-cf") + 1]
    note = f"{x['name']} (pid {x['pid']})" + (f", config {cf}" if cf else "") + (f", unit {x['unit']}" if x["unit"] else "")
    if x["outside_service"]:
        note += " — ATENÇÃO: roda numa sessão de usuário, fora de uma unit systemd (não volta sozinho após reboot/logout)"
    return {"listening": listen, "process": x["name"], "pid": x["pid"], "config": cf, "unit": x["unit"], "outside_service": x["outside_service"], "note": note}
