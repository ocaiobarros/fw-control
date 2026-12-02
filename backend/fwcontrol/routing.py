"""Rotas e links gerenciados pelo painel (owner 2026-12-02: "pode seguir com rotas e os dois links … não derruba
a minha navegação e nenhum serviço").

Identidade: tudo que o produto cria no kernel usa `proto 250` (rotas) e `protocol 250` (regras de política).
O painel NUNCA apaga/altera rotas ou regras de outra origem (DHCP, kernel, Tailscale, scripts).

Documento:
  links          [{id, name, iface, gw, src, table, role: primary|backup}]
                 → "respostas pelo mesmo link": para cada link, tabela própria com a rota padrão dele e duas regras:
                     prio P   from <src> lookup main suppress_prefixlength 0   (redes locais/conectadas continuam valendo)
                     prio P+1 from <src> lookup <table>                         (o resto sai pelo próprio link)
                   Isso só afeta pacotes com ORIGEM no IP daquele link — a navegação (rota padrão) não muda.
  failover       {enabled}: quando o principal cai e o reserva está saudável, o monitor pede a rota
                 `default via <gw reserva> metric 10 proto 250` (preferida sobre a do DHCP, metric 100, que NÃO é apagada);
                 quando o principal volta, essa rota é retirada.
  static_routes  [{id, dst, gw, dev, metric, description}] — nunca default (0/0): rota padrão é do failover.
"""
from __future__ import annotations

import ipaddress
import re
from typing import Dict, List, Optional

PROTO = "250"
PRIO_BASE = 5300                 # depois das regras do Tailscale (5210–5270), antes de main (32766)
TABLE_MIN, TABLE_MAX = 200, 250
FAILOVER_METRIC = 10
ID_RE = re.compile(r"^[a-z0-9]{2,16}$")
IFNAME_RE = re.compile(r"^[A-Za-z0-9._-]{1,15}$")
DESC_RE = re.compile(r"^[^\"\\\n\r]{0,80}$")
PROTECTED_NETS = [ipaddress.ip_network(n) for n in ("100.64.0.0/10", "127.0.0.0/8", "224.0.0.0/4")]


class Invalid(ValueError):
    pass


def _ip(v, field) -> str:
    try:
        a = ipaddress.ip_address(str(v or "").strip())
    except ValueError:
        raise Invalid(f"{field}: IP inválido '{v}'")
    if a.version != 4:
        raise Invalid(f"{field}: só IPv4")
    return str(a)


def _if(v, field, known: Optional[set]) -> str:
    v = str(v or "").strip()
    if not IFNAME_RE.match(v):
        raise Invalid(f"{field}: interface inválida '{v}'")
    if known is not None and v not in known:
        raise Invalid(f"{field}: interface '{v}' não existe")
    return v


def normalize(doc: dict, known_ifaces: Optional[set] = None, connected: Optional[Dict[str, List[str]]] = None) -> dict:
    """connected: iface → redes conectadas (para validar que o gateway está na rede da interface)."""
    if not isinstance(doc, dict):
        raise Invalid("documento inválido")
    links, seen_ids, seen_tables, seen_if = [], set(), set(), set()
    for i, l in enumerate(doc.get("links") or [], 1):
        if not isinstance(l, dict):
            raise Invalid(f"link {i}: inválido")
        lid = str(l.get("id") or "")
        if not ID_RE.match(lid) or lid in seen_ids:
            raise Invalid(f"link {i}: id inválido/repetido")
        iface = _if(l.get("iface"), f"link {i}: interface", known_ifaces)
        if iface in seen_if:
            raise Invalid(f"link {i}: interface {iface} já usada por outro link")
        gw, src = _ip(l.get("gw"), f"link {i}: gateway"), _ip(l.get("src"), f"link {i}: IP do firewall no link")
        if connected is not None:
            nets = [ipaddress.ip_network(n) for n in connected.get(iface, [])]
            if not any(ipaddress.ip_address(gw) in n for n in nets):
                raise Invalid(f"link {i}: gateway {gw} não está em nenhuma rede da {iface}")
            if not any(ipaddress.ip_address(src) in n for n in nets):
                raise Invalid(f"link {i}: {src} não é um IP da {iface}")
        try:
            table = int(l.get("table"))
        except (TypeError, ValueError):
            raise Invalid(f"link {i}: tabela inválida")
        if not TABLE_MIN <= table <= TABLE_MAX or table in seen_tables:
            raise Invalid(f"link {i}: tabela deve ser {TABLE_MIN}–{TABLE_MAX} e única")
        role = l.get("role")
        if role not in ("primary", "backup"):
            raise Invalid(f"link {i}: papel deve ser principal ou reserva")
        name = str(l.get("name") or iface).strip()[:40]
        if not DESC_RE.match(name):
            raise Invalid(f"link {i}: nome inválido")
        seen_ids.add(lid), seen_tables.add(table), seen_if.add(iface)
        links.append({"id": lid, "name": name, "iface": iface, "gw": gw, "src": src, "table": table, "role": role})
    if len(links) > 4:
        raise Invalid("no máximo 4 links")
    if sum(1 for l in links if l["role"] == "primary") > 1 or sum(1 for l in links if l["role"] == "backup") > 1:
        raise Invalid("no máximo um link principal e um reserva")
    fo = doc.get("failover") or {}
    failover = {"enabled": bool(fo.get("enabled"))}
    if failover["enabled"] and not (any(l["role"] == "primary" for l in links) and any(l["role"] == "backup" for l in links)):
        raise Invalid("failover exige um link principal e um reserva")
    routes, seen = [], set()
    for i, r in enumerate(doc.get("static_routes") or [], 1):
        rid = str((r or {}).get("id") or "")
        if not ID_RE.match(rid) or rid in seen:
            raise Invalid(f"rota {i}: id inválido/repetido")
        try:
            dst = ipaddress.ip_network(str(r.get("dst") or "").strip(), strict=False)
        except ValueError:
            raise Invalid(f"rota {i}: destino inválido '{r.get('dst')}'")
        if dst.version != 4:
            raise Invalid(f"rota {i}: só IPv4")
        if dst.prefixlen == 0:
            raise Invalid(f"rota {i}: rota padrão (0.0.0.0/0) não é permitida aqui — use o failover dos links")
        if any(dst.overlaps(p) for p in PROTECTED_NETS):
            raise Invalid(f"rota {i}: {dst} sobrepõe faixa protegida (Tailscale/loopback/multicast)")
        dev = _if(r.get("dev"), f"rota {i}: interface", known_ifaces)
        gw = _ip(r.get("gw"), f"rota {i}: gateway") if r.get("gw") else None
        try:
            metric = int(r.get("metric") or 50)
        except (TypeError, ValueError):
            raise Invalid(f"rota {i}: métrica inválida")
        if not 1 <= metric <= 9999:
            raise Invalid(f"rota {i}: métrica 1–9999")
        desc = str(r.get("description") or "").strip()
        if not DESC_RE.match(desc):
            raise Invalid(f"rota {i}: descrição inválida")
        seen.add(rid)
        routes.append({"id": rid, "dst": str(dst), "gw": gw, "dev": dev, "metric": metric, "description": desc})
    if len(routes) > 200:
        raise Invalid("no máximo 200 rotas")
    return {"links": links, "failover": failover, "static_routes": routes}


def desired(doc: dict, failover_on_backup: bool = False) -> dict:
    """Estado que o produto quer no kernel: rotas (main + tabelas dos links) e regras de política."""
    routes, rules = [], []
    for n, l in enumerate(doc["links"]):
        routes.append({"dst": "default", "gw": l["gw"], "dev": l["iface"], "table": str(l["table"]), "metric": None})
        p = PRIO_BASE + 2 * n
        rules.append({"priority": p, "src": l["src"], "table": "main", "suppress_prefixlength": 0})
        rules.append({"priority": p + 1, "src": l["src"], "table": str(l["table"])})
    for r in doc["static_routes"]:
        routes.append({"dst": r["dst"], "gw": r["gw"], "dev": r["dev"], "table": "main", "metric": r["metric"]})
    if failover_on_backup and doc["failover"]["enabled"]:
        b = next(l for l in doc["links"] if l["role"] == "backup")
        routes.append({"dst": "default", "gw": b["gw"], "dev": b["iface"], "table": "main", "metric": FAILOVER_METRIC})
    return {"routes": routes, "rules": rules}


def _route_argv(verb: str, r: dict) -> List[str]:
    a = ["ip", "-4", "route", verb, r["dst"]]
    if r.get("gw"):
        a += ["via", r["gw"]]
    a += ["dev", r["dev"], "table", r["table"], "proto", PROTO]
    if r.get("metric") is not None:
        a += ["metric", str(r["metric"])]
    return a


def _rule_argv(verb: str, r: dict) -> List[str]:
    a = ["ip", "-4", "rule", verb, "priority", str(r["priority"]), "from", r["src"], "lookup", r["table"]]
    if "suppress_prefixlength" in r:
        a += ["suppress_prefixlength", str(r["suppress_prefixlength"])]
    return a + ["protocol", PROTO]


def current(route_json: List[dict], rule_json: List[dict]) -> dict:
    """Do `ip -j -4 route show table all proto 250` e `ip -j -4 rule show`: só o que é do produto."""
    routes = [{"dst": r.get("dst"), "gw": r.get("gateway"), "dev": r.get("dev"), "table": str(r.get("table", "main")),
               "metric": r.get("metric")} for r in route_json if str(r.get("protocol")) in (PROTO, "250")]
    rules = []
    for r in rule_json:
        if str(r.get("protocol")) != PROTO:
            continue
        x = {"priority": r.get("priority"), "src": r.get("src"), "table": str(r.get("table"))}
        if "suppress_prefixlen" in r or "suppress_prefixlength" in r:
            x["suppress_prefixlength"] = int(r.get("suppress_prefixlen", r.get("suppress_prefixlength")))
        rules.append(x)
    return {"routes": routes, "rules": rules}


def _rkey(r):
    return (r["dst"], r.get("gw"), r["dev"], r["table"], r.get("metric"))


def _ukey(r):
    return (r["priority"], r["src"], r["table"], r.get("suppress_prefixlength"))


def commands(want: dict, have: dict) -> List[List[str]]:
    """Comandos mínimos: primeiro ADICIONA o que falta, depois REMOVE o que sobrou (nunca deixa o produto sem rota que
    já existia antes de a nova estar no lugar). Só toca itens proto 250."""
    hk = {_rkey(r) for r in have["routes"]}
    wk = {_rkey(r) for r in want["routes"]}
    hu = {_ukey(r) for r in have["rules"]}
    wu = {_ukey(r) for r in want["rules"]}
    cmds = [_route_argv("add", r) for r in want["routes"] if _rkey(r) not in hk]
    cmds += [_rule_argv("add", r) for r in want["rules"] if _ukey(r) not in hu]
    cmds += [_rule_argv("del", r) for r in have["rules"] if _ukey(r) not in wu]
    cmds += [_route_argv("del", r) for r in have["routes"] if _rkey(r) not in wk]
    return cmds


def matches(want: dict, have: dict) -> List[str]:
    probs = []
    if {_rkey(r) for r in want["routes"]} != {_rkey(r) for r in have["routes"]}:
        probs.append("rotas do painel diferem do esperado")
    if {_ukey(r) for r in want["rules"]} != {_ukey(r) for r in have["rules"]}:
        probs.append("regras de política do painel diferem do esperado")
    return probs


def diff(old: dict, new: dict) -> List[dict]:
    ch = []
    ol, nl = {l["id"]: l for l in old.get("links", [])}, {l["id"]: l for l in new.get("links", [])}
    ch += [{"op": "ADD", "what": "link", "item": nl[k]} for k in nl if k not in ol]
    ch += [{"op": "REMOVE", "what": "link", "item": ol[k]} for k in ol if k not in nl]
    ch += [{"op": "CHANGE", "what": "link", "item": nl[k], "before": ol[k]} for k in nl if k in ol and ol[k] != nl[k]]
    orr, nr = {r["id"]: r for r in old.get("static_routes", [])}, {r["id"]: r for r in new.get("static_routes", [])}
    ch += [{"op": "ADD", "what": "rota", "item": nr[k]} for k in nr if k not in orr]
    ch += [{"op": "REMOVE", "what": "rota", "item": orr[k]} for k in orr if k not in nr]
    ch += [{"op": "CHANGE", "what": "rota", "item": nr[k], "before": orr[k]} for k in nr if k in orr and orr[k] != nr[k]]
    if (old.get("failover") or {}).get("enabled", False) != new["failover"]["enabled"]:
        ch.append({"op": "CHANGE", "what": "failover", "item": new["failover"]})
    return ch


EMPTY = {"links": [], "failover": {"enabled": False}, "static_routes": []}
