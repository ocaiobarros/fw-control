"""Regras gerenciadas pelo painel (escrita em produção, autorizada pelo owner em 2026-12-02).

Modelo de convivência com os scripts existentes (inframais-rede.service: mooo-input-fw.sh e lan-emergencia.sh, que
APAGAM e RECRIAM as tabelas a cada execução):
  * O painel NUNCA edita regras dos scripts. Ele mantém CHAINS PRÓPRIAS dentro das tabelas existentes:
        ip mooo_input  → chain fwc_input    (acesso AO firewall: liberar/bloquear)
        ip mooo_emerg  → chain fwc_forward  (tráfego ATRAVÉS do firewall: liberar/bloquear)
    ligadas por UM desvio (`jump`, comentário "fwc:hook") logo após o descarte de pacotes inválidos da base chain.
    Motivo: no nftables um DROP em qualquer base chain é final — uma tabela separada não consegue LIBERAR o que a
    mooo_input bloqueia; por isso o desvio precisa estar dentro dela.
  * Redirecionamento de porta (DNAT) fica numa tabela só do produto: ip fwcontrol / chain prerouting (nat, dstnat),
    acompanhado da liberação correspondente em fwc_forward (ct status dnat).
  * Toda regra leva o comentário "fwc:m:<id>" (identidade estável, visível na tela de regras).
  * O conjunto é reaplicado inteiro, numa única transação `nft -f` (atômica: ou tudo, ou nada).

Este módulo é PURO: valida e compila. Quem executa é o fw-control-apply-helper (root, CAP_NET_ADMIN).
"""
from __future__ import annotations

import ipaddress
import json
import re
from typing import Dict, List, Optional, Tuple

KINDS = ("ALLOW_IN", "BLOCK_IN", "ALLOW_FWD", "BLOCK_FWD", "PORT_FWD", "MASQ_OUT")
KIND_LABEL = {"ALLOW_IN": "Liberar acesso ao firewall", "BLOCK_IN": "Bloquear acesso ao firewall",
              "ALLOW_FWD": "Liberar tráfego entre redes", "BLOCK_FWD": "Bloquear tráfego entre redes",
              "PORT_FWD": "Redirecionar porta (DNAT)", "MASQ_OUT": "Mascarar saída (MASQUERADE)"}
PROTOS = ("tcp", "udp", "tcp+udp", "any")
MAX_RULES = 300
IFNAME_RE = re.compile(r"^[A-Za-z0-9._-]{1,15}$")
ID_RE = re.compile(r"^[a-z0-9]{6,16}$")
PORT_RE = re.compile(r"^\d{1,5}(-\d{1,5})?$")
DESC_RE = re.compile(r"^[^\"\\\n\r]{0,80}$")

INPUT = ("ip", "mooo_input", "input", "fwc_input")          # family, table, base chain, managed chain
FORWARD = ("ip", "mooo_emerg", "emerg_fwd", "fwc_forward")
NAT_TABLE = ("ip", "fwcontrol")


class Invalid(ValueError):
    pass


def _flat(s):
    return ",".join(str(x) for x in s) if isinstance(s, (list, tuple)) else s


def _ports(s, field: str) -> List[str]:
    s = _flat(s)
    if s is None or str(s).strip() == "":
        return []
    out = []
    for p in str(s).replace(" ", "").split(","):
        if not PORT_RE.match(p):
            raise Invalid(f"{field}: porta inválida '{p}' (use 80, 80,443 ou 8000-8010)")
        a, _, b = p.partition("-")
        lo, hi = int(a), int(b or a)
        if not (1 <= lo <= 65535 and 1 <= hi <= 65535 and lo <= hi):
            raise Invalid(f"{field}: porta fora de 1-65535 '{p}'")
        out.append(f"{lo}-{hi}" if hi != lo else str(lo))
    if len(out) > 32:
        raise Invalid(f"{field}: no máximo 32 portas/faixas")
    return out


def _nets(s, field: str) -> List[str]:
    s = _flat(s)
    if s is None or str(s).strip() == "":
        return []
    out = []
    for x in str(s).replace(" ", "").split(","):
        try:
            n = ipaddress.ip_network(x, strict=False)
        except ValueError:
            raise Invalid(f"{field}: endereço/rede inválido '{x}'")
        if n.version != 4:
            raise Invalid(f"{field}: só IPv4 nesta versão ('{x}')")
        out.append(str(n.network_address) if n.prefixlen == 32 else str(n))
    if len(out) > 64:
        raise Invalid(f"{field}: no máximo 64 endereços")
    return out


def _host(s: Optional[str], field: str) -> str:
    try:
        a = ipaddress.ip_address(str(s or "").strip())
    except ValueError:
        raise Invalid(f"{field}: IP inválido '{s}'")
    if a.version != 4:
        raise Invalid(f"{field}: só IPv4")
    return str(a)


def _if(s: Optional[str], field: str, known: Optional[set]) -> Optional[str]:
    if s is None or str(s).strip() == "":
        return None
    s = str(s).strip()
    if not IFNAME_RE.match(s):
        raise Invalid(f"{field}: nome de interface inválido '{s}'")
    if known is not None and s not in known:
        raise Invalid(f"{field}: interface '{s}' não existe neste firewall")
    return s


def normalize(rule: dict, known_ifaces: Optional[set] = None) -> dict:
    """Valida e normaliza uma regra. Levanta Invalid com mensagem em português."""
    if not isinstance(rule, dict):
        raise Invalid("regra inválida")
    rid = str(rule.get("id") or "")
    if not ID_RE.match(rid):
        raise Invalid("id inválido")
    kind = rule.get("kind")
    if kind not in KINDS:
        raise Invalid(f"tipo inválido: {kind}")
    proto = rule.get("proto") or "any"
    if proto not in PROTOS:
        raise Invalid(f"protocolo inválido: {proto}")
    desc = str(rule.get("description") or "").strip()
    if not DESC_RE.match(desc):
        raise Invalid("descrição: até 80 caracteres, sem aspas nem barra invertida")
    n = {"id": rid, "kind": kind, "enabled": bool(rule.get("enabled", True)), "proto": proto,
         "iif": _if(rule.get("iif"), "interface de entrada", known_ifaces),
         "oif": _if(rule.get("oif"), "interface de saída", known_ifaces) if kind in ("ALLOW_FWD", "BLOCK_FWD", "MASQ_OUT") else None,
         "src": _nets(rule.get("src"), "origem"),
         "dst": _nets(rule.get("dst"), "destino") if kind in ("ALLOW_FWD", "BLOCK_FWD", "PORT_FWD") else [],
         "dport": _ports(rule.get("dport"), "porta"), "to_addr": None, "to_port": None, "description": desc}
    if n["dport"] and proto == "any":
        raise Invalid("porta exige protocolo TCP, UDP ou TCP+UDP")
    if kind == "PORT_FWD":
        if proto == "any" or not n["dport"]:
            raise Invalid("redirecionamento exige protocolo e porta de entrada")
        if not n["iif"]:
            raise Invalid("redirecionamento exige a interface de entrada (ex.: enp3s0)")
        n["to_addr"] = _host(rule.get("to_addr"), "destino interno")
        tp = _ports(rule.get("to_port"), "porta interna")
        if len(tp) > 1 or (tp and "-" in tp[0]):
            raise Invalid("porta interna: uma única porta")
        n["to_port"] = tp[0] if tp else None
        if n["to_port"] and (len(n["dport"]) > 1 or "-" in n["dport"][0]):
            raise Invalid("trocar a porta só é possível com uma única porta de entrada")
    if kind == "MASQ_OUT":
        if not n["oif"]:
            raise Invalid("mascarar saída exige a interface de saída (ex.: enp1s0)")
        n["iif"] = None
    if kind in ("BLOCK_IN", "BLOCK_FWD") and not (n["src"] or n["dst"] or n["dport"] or n["iif"] or n["oif"]):
        raise Invalid("bloqueio sem nenhum critério bloquearia TUDO — informe origem, destino, porta ou interface")
    if kind == "ALLOW_IN" and not (n["dport"] or n["src"]):
        raise Invalid("liberar acesso ao firewall exige porta ou origem (não liberamos tudo)")
    return n


def normalize_all(rules: List[dict], known_ifaces: Optional[set] = None) -> List[dict]:
    if not isinstance(rules, list) or len(rules) > MAX_RULES:
        raise Invalid(f"lista de regras inválida (máximo {MAX_RULES})")
    out, seen = [], set()
    for i, r in enumerate(rules, 1):
        try:
            n = normalize(r, known_ifaces)
        except Invalid as e:
            raise Invalid(f"regra {i}: {e}")
        if n["id"] in seen:
            raise Invalid(f"regra {i}: id repetido")
        seen.add(n["id"])
        out.append(n)
    return out


def _set(vals: List[str]) -> str:
    return vals[0] if len(vals) == 1 else "{ " + ", ".join(vals) + " }"


def _l4(proto: str, ports: List[str]) -> str:
    if proto == "any":
        return ""
    if proto == "tcp+udp":
        return "meta l4proto { tcp, udp }" + (f" th dport {_set(ports)}" if ports else "")
    return f"{proto} dport {_set(ports)}" if ports else f"meta l4proto {proto}"


def _match(n: dict, dport_override: Optional[List[str]] = None, dst_override: Optional[List[str]] = None) -> str:
    parts = []
    if n.get("iif"):
        parts.append(f'iifname "{n["iif"]}"')
    if n.get("oif"):
        parts.append(f'oifname "{n["oif"]}"')
    if n["src"]:
        parts.append(f"ip saddr {_set(n['src'])}")
    dst = n["dst"] if dst_override is None else dst_override
    if dst:
        parts.append(f"ip daddr {_set(dst)}")
    l4 = _l4(n["proto"], n["dport"] if dport_override is None else dport_override)
    if l4:
        parts.append(l4)
    return " ".join(parts)


def _c(n: dict, suffix: str = "") -> str:
    return f'comment "fwc:m:{n["id"]}{suffix}"'


def compile_rules(rules: List[dict]) -> Dict[str, List[str]]:
    """→ {'input': [...], 'forward': [...], 'nat': [...]} (corpos de regra nft, na ordem da lista)."""
    out = {"input": [], "forward": [], "nat": [], "postrouting": []}
    for n in rules:
        if not n["enabled"]:
            continue
        k = n["kind"]
        if k in ("ALLOW_IN", "BLOCK_IN"):
            out["input"].append(f"{_match(n)} {'accept' if k == 'ALLOW_IN' else 'drop'} {_c(n)}".strip())
        elif k == "MASQ_OUT":
            out["postrouting"].append(f"{_match(n)} masquerade {_c(n)}")
        elif k in ("ALLOW_FWD", "BLOCK_FWD"):
            out["forward"].append(f"{_match(n)} {'accept' if k == 'ALLOW_FWD' else 'drop'} {_c(n)}".strip())
        else:
            to = n["to_addr"] + (f":{n['to_port']}" if n["to_port"] else "")
            out["nat"].append(f"{_match(n)} dnat to {to} {_c(n)}")
            fwd_ports = [n["to_port"]] if n["to_port"] else n["dport"]
            fw = {**n, "iif": n["iif"], "oif": None, "src": n["src"]}
            out["forward"].append(f"{_match(fw, fwd_ports, [n['to_addr']])} ct status dnat accept {_c(n, ':fwd')}")
    return out


def script(compiled: Dict[str, List[str]], hooks: Dict[str, Optional[dict]]) -> str:
    """Transação nft completa (atômica). `hooks[x]` = {'present': bool, 'after_handle': int|None} vindo do estado real."""
    L = ["#!/usr/sbin/nft -f", "# fw-control: regras gerenciadas pelo painel (transação única)"]
    for key, (fam, table, base, chain) in (("input", INPUT), ("forward", FORWARD)):
        h = hooks.get(key)
        if h is None:                      # tabela dos scripts ausente: não criamos a tabela deles
            if compiled[key]:
                raise Invalid(f"tabela {fam} {table} não existe agora — regras de {'entrada' if key == 'input' else 'encaminhamento'} não podem ser aplicadas")
            continue
        L.append(f"add chain {fam} {table} {chain}")
        L.append(f"flush chain {fam} {table} {chain}")
        for body in compiled[key]:
            L.append(f"add rule {fam} {table} {chain} {body}")
        if not h["present"]:
            pos = f" position {int(h['after_handle'])}" if h.get("after_handle") else ""
            verb = "add" if pos else "insert"
            L.append(f'{verb} rule {fam} {table} {base}{pos} jump {chain} comment "fwc:hook"')
    fam, table = NAT_TABLE
    L.append(f"add table {fam} {table}")
    L.append(f"add chain {fam} {table} prerouting {{ type nat hook prerouting priority dstnat; policy accept; }}")
    L.append(f"flush chain {fam} {table} prerouting")
    for body in compiled["nat"]:
        L.append(f"add rule {fam} {table} prerouting {body}")
    L.append(f"add chain {fam} {table} postrouting {{ type nat hook postrouting priority srcnat; policy accept; }}")
    L.append(f"flush chain {fam} {table} postrouting")
    for body in compiled.get("postrouting", []):
        L.append(f"add rule {fam} {table} postrouting {body}")
    return "\n".join(L) + "\n"


def find_hooks(nft_json: dict) -> Dict[str, Optional[dict]]:
    """Do `nft -j list ruleset`: para cada base chain alvo, se o desvio fwc:hook existe e após qual regra inserir
    (a de descarte de inválidos; senão a de established,related; senão no topo)."""
    items = (nft_json or {}).get("nftables", [])
    out: Dict[str, Optional[dict]] = {}
    for key, (fam, table, base, _chain) in (("input", INPUT), ("forward", FORWARD)):
        if not any("chain" in i and i["chain"].get("family") == fam and i["chain"].get("table") == table
                   and i["chain"].get("name") == base for i in items):
            out[key] = None
            continue
        rules = [i["rule"] for i in items if "rule" in i and i["rule"].get("family") == fam
                 and i["rule"].get("table") == table and i["rule"].get("chain") == base]
        present = any(r.get("comment") == "fwc:hook" for r in rules)
        after = None
        for want in ("invalid", "established"):
            for r in rules:
                e = json.dumps(r.get("expr", []))
                if want == "invalid" and '"invalid"' in e and '"drop"' in e:
                    after = r["handle"]
                    break
                if want == "established" and '"established"' in e and '"accept"' in e:
                    after = r["handle"]
                    break
            if after:
                break
        out[key] = {"present": present, "after_handle": after}
    return out


def diff(old: List[dict], new: List[dict]) -> List[dict]:
    o = {r["id"]: r for r in old}
    nw = {r["id"]: r for r in new}
    ch = [{"op": "ADD", "id": i, "rule": nw[i]} for i in nw if i not in o]
    ch += [{"op": "REMOVE", "id": i, "rule": o[i]} for i in o if i not in nw]
    ch += [{"op": "CHANGE", "id": i, "rule": nw[i], "before": o[i]} for i in nw if i in o and o[i] != nw[i]]
    order_changed = [r["id"] for r in old if r["id"] in nw] != [r["id"] for r in new if r["id"] in o]
    if order_changed:
        ch.append({"op": "REORDER", "id": None})
    return ch


def lockout_warnings(rules: List[dict]) -> List[str]:
    """Avisos (não bloqueiam: o desfazer automático cobre) para bloqueios que podem cortar o acesso ao painel."""
    w = []
    mgmt = {"22", "443", "9443", "8443"}
    for n in rules:
        if n["kind"] == "BLOCK_IN" and n["enabled"]:
            ports = set(n["dport"])
            if not ports or ports & mgmt or n.get("iif") in (None, "tailscale0", "tun0", "enp4s0"):
                w.append(f"'{n['description'] or n['id']}' pode bloquear o acesso ao painel/SSH. Se isso acontecer, "
                         f"não será possível confirmar e tudo volta sozinho em 2 minutos.")
    return w
