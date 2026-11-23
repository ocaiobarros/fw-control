"""Read-only access to the OBSERVED state written by the collector (never touches the kernel)."""
from __future__ import annotations

import ipaddress
import json
import os
from typing import Any, Optional

from .importer import ImportedRuleset, parse
from .prodpath import ObservedNet


class ObservedRepo:
    def __init__(self, directory: str):
        self.dir = directory
        self._cache = {}

    def raw(self, name: str) -> Optional[dict]:
        p = os.path.join(self.dir, f"{name}.json")
        try:
            st = os.stat(p)
        except FileNotFoundError:
            return None
        hit = self._cache.get(name)
        if hit and hit[0] == st.st_mtime_ns:
            return hit[1]
        with open(p) as f:
            obj = json.load(f)
        self._cache[name] = (st.st_mtime_ns, obj)
        return obj

    def data(self, name: str, default: Any = None):
        r = self.raw(name)
        return r["data"] if r else default

    def collected_at(self, name: str) -> Optional[str]:
        r = self.raw(name)
        return r["collected_at"] if r else None

    def ruleset(self) -> Optional[ImportedRuleset]:
        nft = self.data("nft")
        if nft is None:
            return None
        key = ("ruleset", self.raw("nft") and self.collected_at("nft"))
        hit = self._cache.get(key)
        if hit:
            return hit
        rs = parse(nft)
        self._cache[key] = rs
        return rs

    def net(self) -> Optional[ObservedNet]:
        r4, r6 = self.data("routes4"), self.data("routes6")
        if r4 is None or r6 is None:
            return None
        r4 = [r for r in r4 if ":" not in r.get("dst", "")]
        return ObservedNet(r4, r6, self.data("rules4", []), self.data("rules6", []), self.data("addresses", []))

    def interfaces(self) -> list:
        links = self.data("links", []) or []
        addrs = {a["ifname"]: a for a in (self.data("addresses", []) or [])}
        rates = self.data("rates", {}) or {}
        speeds = self.data("link_speed", {}) or {}
        out = []
        for l in links:
            name = l.get("ifname")
            li = l.get("linkinfo", {}) or {}
            kind = li.get("info_kind") or ("loopback" if l.get("link_type") == "loopback" else
                                            "physical" if l.get("link_type") == "ether" else l.get("link_type"))
            st = l.get("stats64", {})
            a = addrs.get(name, {})
            r = rates.get(name)
            out.append({
                "name": name, "kind": kind, "state": l.get("operstate"), "mtu": l.get("mtu"), "mac": l.get("address"),
                "flags": l.get("flags", []), "parent": l.get("link"),
                "vlan_id": (li.get("info_data") or {}).get("id") if kind == "vlan" else None,
                "ipv4": [f'{x["local"]}/{x["prefixlen"]}' for x in a.get("addr_info", []) if x.get("family") == "inet"],
                "ipv6": [f'{x["local"]}/{x["prefixlen"]}' for x in a.get("addr_info", []) if x.get("family") == "inet6"],
                "rx_bytes": st.get("rx", {}).get("bytes"), "tx_bytes": st.get("tx", {}).get("bytes"),
                "rx_errors": st.get("rx", {}).get("errors"), "tx_errors": st.get("tx", {}).get("errors"),
                "rx_dropped": st.get("rx", {}).get("dropped"), "tx_dropped": st.get("tx", {}).get("dropped"),
                "rx_bps": r and r["rx_bps"], "tx_bps": r and r["tx_bps"], "rx_pps": r and r["rx_pps"], "tx_pps": r and r["tx_pps"],
                **_speed(name, kind, l.get("link"), speeds),
            })
        return out

    def wan_ipv6(self, ifname: str) -> Optional[str]:
        for a in self.data("addresses", []) or []:
            if a["ifname"] == ifname:
                for x in a.get("addr_info", []):
                    if x.get("family") == "inet6" and x.get("scope") == "global":
                        return x["local"]
        return None

    def local_ipv4(self, ifname: str) -> Optional[str]:
        for a in self.data("addresses", []) or []:
            if a["ifname"] == ifname:
                for x in a.get("addr_info", []):
                    if x.get("family") == "inet":
                        return x["local"]
        return None


SPECIAL_V4 = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10",
                                                 "127.0.0.0/8", "169.254.0.0/16", "192.0.2.0/24", "198.51.100.0/24",
                                                 "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4", "0.0.0.0/8")]
SPECIAL_V6 = [ipaddress.ip_network(n) for n in ("fc00::/7", "fe80::/10", "::1/128", "2001:db8::/32", "ff00::/8", "::/128")]


def is_special(ip: str) -> bool:
    """RFC 6890 special-purpose (subset). 100.64/10 (RFC 6598) is special, NOT automatically spoofing."""
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return True
    return any(a in n for n in (SPECIAL_V4 if a.version == 4 else SPECIAL_V6))


def _speed(name, kind, parent, speeds: dict) -> dict:
    """speed_mbps só quando o kernel mede de verdade: interface física com link, ou VLAN herdando da física-mãe."""
    if not speeds:
        return {"speed_mbps": None, "duplex": None, "speed_note": "não coletado"}
    src = speeds.get(parent) if kind == "vlan" and parent else speeds.get(name)
    if not src:
        return {"speed_mbps": None, "duplex": None, "speed_note": "não observado"}
    if not src.get("physical"):
        return {"speed_mbps": None, "duplex": None, "speed_note": "virtual (sem velocidade física)"}
    sp = src.get("speed")
    if sp is None or sp < 0:
        return {"speed_mbps": None, "duplex": None, "speed_note": "sem link"}
    return {"speed_mbps": sp, "duplex": src.get("duplex"), "speed_note": f"herdada de {parent}" if kind == "vlan" else None}
