"""Exceções de DNS por ORIGEM (pedido do owner em 2026-12-11: "um recurso pra eu liberar isso via frontend").

O unbound da caixa bloqueia nomes por "view" (ex.: view "restrito" = 172.16.1.0/24 com facebook.com always_nxdomain).
Uma exceção dá a UMA máquina (IPv4 /32) uma view própria que é CÓPIA da view que ela já recebe (mesmos bloqueios,
mesmo view-first) + `transparent` só para os nomes liberados (e seus subdomínios). Nada mais muda:
  * as views existentes (inframais.conf etc.) nunca são editadas — o painel só escreve o arquivo CONF_NAME;
  * nomes da lista de bloqueio GERAL (malware, fora de view) não podem ser liberados por aqui (o unbound consulta a
    lista geral depois da view quando a view diz "transparent", então a exceção não teria efeito — recusamos);
  * máquina sem view de bloqueio = nada a liberar (recusado).

Documento: {"exceptions": [{id, name, src, domains: [..]}]}
"""
from __future__ import annotations

import glob
import ipaddress
import os
import re
from typing import Dict, Iterable, List, Optional, Tuple

CONF_NAME = "excecoes-por-origem.conf"
VIEW_PREFIX = "fwc-"
ID_RE = re.compile(r"^[a-z0-9]{2,16}$")
NAME_RE = re.compile(r"^[^\"\\\n\r#]{1,60}$")
LABEL_RE = re.compile(r"^(?!-)[a-z0-9_-]{1,63}(?<!-)$")
MAX_EXC, MAX_DOMAINS = 50, 20
BLOCKING = {"deny", "refuse", "static", "redirect", "inform_deny", "inform_redirect", "always_refuse", "always_nxdomain",
            "always_null", "always_deny", "block_a"}
ALLOW_ACTIONS = {"allow", "allow_setrd", "allow_snoop", "allow_cookie"}
EMPTY = {"exceptions": []}


class Invalid(ValueError):
    pass


# ------------------------------------------------------------------ leitura da configuração do unbound
def _strip_comment(line: str) -> str:
    out, q = [], False
    for ch in line:
        if ch == '"':
            q = not q
        elif ch == "#" and not q:
            break
        out.append(ch)
    return "".join(out).strip()


def _unq(v: str) -> str:
    v = v.strip()
    return v[1:-1] if len(v) >= 2 and v[0] == v[-1] == '"' else v


def _zone(v: str) -> str:
    return _unq(v).rstrip(".").lower()


_ZONE_LINE = re.compile(r'^\s*local-zone:\s*"?([^"\s]+?)\.?"?\s+(\S+)')


def parse(texts: Iterable[Tuple[str, str]], read=None, with_global: bool = False) -> dict:
    """texts: (caminho, conteúdo) dos arquivos de configuração, EXCETO o nosso. read(path)->str para seguir `include:`
    (só quando with_global — a lista geral tem ~10 MB)."""
    access: List[Tuple[ipaddress.IPv4Network, str]] = []
    vmap: List[Tuple[ipaddress.IPv4Network, str]] = []
    views: Dict[str, dict] = {}
    gzones: Dict[str, str] = {}

    def walk(text: str, depth: int, clause: Optional[str] = None):
        cur = None
        for raw in text.splitlines():
            line = _strip_comment(raw)
            if not line:
                continue
            key, _, val = line.partition(":")
            key, val = key.strip(), val.strip()
            if not val and re.fullmatch(r"[a-z-]+", key):
                clause = key
                if clause == "view":
                    cur = {"name": None, "first": False, "zones": [], "data": []}
                continue
            if clause == "server":
                if key == "access-control":
                    p = val.split()
                    if len(p) >= 2:
                        try:
                            access.append((ipaddress.ip_network(p[0], strict=False), p[1]))
                        except ValueError:
                            pass
                elif key == "access-control-view":
                    p = val.split()
                    if len(p) >= 2:
                        try:
                            vmap.append((ipaddress.ip_network(p[0], strict=False), _unq(p[1])))
                        except ValueError:
                            pass
                elif key == "local-zone" and with_global:
                    p = val.split()
                    if len(p) >= 2:
                        gzones[_zone(p[0])] = p[1]
                elif key == "include" and with_global and read and depth < 3:
                    path = _unq(val)
                    for f in sorted(glob.glob(path)):
                        txt = read(f)
                        if txt is None:
                            continue
                        if len(txt) > 1_000_000:            # lista grande: só as linhas local-zone (rápido)
                            for ln in txt.splitlines():
                                m = _ZONE_LINE.match(ln)
                                if m:
                                    gzones[m.group(1).lower()] = m.group(2)
                        else:
                            walk(txt, depth + 1, "server")        # include dentro de server: herda a cláusula
            elif clause == "view" and cur is not None:
                if key == "name":
                    cur["name"] = _unq(val)
                    views[cur["name"]] = cur
                elif key == "view-first":
                    cur["first"] = val.lower() == "yes"
                elif key == "local-zone":
                    p = val.split()
                    if len(p) >= 2:
                        cur["zones"].append((_zone(p[0]), p[1]))
                elif key == "local-data":
                    cur["data"].append(val)

    for _path, text in texts:
        walk(text, 0)
    return {"access": access, "vmap": vmap, "views": views, "global": gzones}


def read_config(conf_dir: str, main: str = "/etc/unbound/unbound.conf", with_global: bool = False) -> dict:
    def rd(p):
        try:
            with open(p, encoding="utf-8", errors="replace") as f:
                return f.read()
        except OSError:
            return None
    files = [main] + sorted(glob.glob(os.path.join(conf_dir, "*.conf")))
    texts = [(p, rd(p) or "") for p in files if os.path.basename(p) != CONF_NAME]
    return parse(texts, rd, with_global)


def _lpm(entries, ip):
    best = None
    for net, v in entries:
        if ip in net and (best is None or net.prefixlen > best[0].prefixlen):
            best = (net, v)
    return best


def base_for(base: dict, src: str) -> Optional[dict]:
    """A view que a máquina recebe HOJE (maior prefixo), sem contar as exceções do painel."""
    ip = ipaddress.ip_address(src)
    m = _lpm(base["vmap"], ip)
    if not m or m[1] not in base["views"]:
        return None
    a = _lpm(base["access"], ip)
    return {"net": str(m[0]), "view": m[1], "action": a[1] if a else None, **base["views"][m[1]]}


def _covering(zones: Dict[str, str], name: str) -> Optional[Tuple[str, str]]:
    labels = name.split(".")
    for i in range(len(labels)):
        z = ".".join(labels[i:])
        if z in zones:
            return z, zones[z]
    return None


def norm_domain(v) -> str:
    d = str(v or "").strip().lower().rstrip(".")
    if d.startswith("*."):
        d = d[2:]
    labels = d.split(".")
    if len(d) > 253 or len(labels) < 2 or not all(LABEL_RE.match(l) for l in labels) or labels[-1].isdigit():
        raise Invalid(f"nome inválido: '{v}'")
    return d


# ------------------------------------------------------------------ documento
def normalize(doc, base: dict) -> Tuple[dict, List[str]]:
    if not isinstance(doc, dict):
        raise Invalid("documento inválido")
    out, warns, ids, srcs = [], [], set(), set()
    items = doc.get("exceptions") or []
    if not isinstance(items, list) or len(items) > MAX_EXC:
        raise Invalid(f"no máximo {MAX_EXC} exceções")
    ours = {str(n) for n, v in base["vmap"] if not v.startswith(VIEW_PREFIX)}
    for i, e in enumerate(items, 1):
        if not isinstance(e, dict):
            raise Invalid(f"exceção {i}: inválida")
        eid = str(e.get("id") or "")
        if not ID_RE.match(eid) or eid in ids:
            raise Invalid(f"exceção {i}: id inválido/repetido")
        name = str(e.get("name") or "").strip()
        if not NAME_RE.match(name):
            raise Invalid(f"exceção {i}: descrição obrigatória (até 60 caracteres, sem aspas/#)")
        try:
            ip = ipaddress.ip_address(str(e.get("src") or "").strip())
        except ValueError:
            raise Invalid(f"exceção {i}: IP da máquina inválido '{e.get('src')}'")
        if ip.version != 4 or ip.is_loopback or ip.is_multicast or ip.is_unspecified:
            raise Invalid(f"exceção {i}: informe o IPv4 de UMA máquina")
        src = str(ip)
        if src in srcs:
            raise Invalid(f"exceção {i}: a máquina {src} já tem outra exceção — edite aquela")
        if f"{src}/32" in ours:
            raise Invalid(f"exceção {i}: {src} já tem uma view própria fora do painel — não mexo nela")
        b = base_for(base, src)
        if b is None:
            raise Invalid(f"exceção {i}: {src} não recebe nenhuma view de bloqueio — não há o que liberar")
        if b["action"] not in ALLOW_ACTIONS:
            raise Invalid(f"exceção {i}: {src} não tem permissão de usar o DNS ({b['action']})")
        raw = e.get("domains") or []
        if not isinstance(raw, list) or not raw or len(raw) > MAX_DOMAINS:
            raise Invalid(f"exceção {i}: informe de 1 a {MAX_DOMAINS} nomes")
        doms: List[str] = []
        vz = dict(b["zones"])
        for r in raw:
            d = norm_domain(r)
            if d in doms:
                continue
            g = _covering({k: v for k, v in base["global"].items() if v in BLOCKING}, d)
            if g:
                raise Invalid(f"exceção {i}: {d} está na lista de bloqueio GERAL ({g[0]}, {g[1]}) — exceção por máquina não "
                              "libera esse tipo de bloqueio")
            c = _covering(vz, d)
            if not c or c[1] not in BLOCKING:
                warns.append(f"{d}: não está bloqueado para {src} hoje (view “{b['view']}”) — a exceção não muda nada para esse nome")
            elif c[0] == d and len(d.split(".")) <= 2:
                warns.append(f"{d}: libera o domínio INTEIRO (todos os subdomínios) para {src}")
            doms.append(d)
        ids.add(eid), srcs.add(src)
        out.append({"id": eid, "name": name, "src": src, "domains": doms})
    return {"exceptions": out}, warns


def render(norm: dict, base: dict) -> str:
    L = ["# ─────────────────────────────────────────────────────────────────────────────",
         "#  Exceções de DNS por ORIGEM — GERADO PELO FIREWALL CONTROL (tela Segurança › Exceções de DNS).",
         "#  NÃO edite à mão: o painel reescreve este arquivo. As views originais (inframais.conf) não são alteradas.",
         "#  Cada máquina listada recebe uma view = cópia da view que ela já recebia + `transparent` nos nomes liberados.",
         "#  Reverter tudo (emergência): remover este arquivo e `unbound-control reload_keep_cache`.",
         "# ─────────────────────────────────────────────────────────────────────────────"]
    exc = norm.get("exceptions") or []
    if not exc:
        L.append("# (nenhuma exceção)")
        return "\n".join(L) + "\n"
    L.append("server:")
    for e in exc:
        b = base_for(base, e["src"])
        if b is None:
            raise Invalid(f"{e['src']}: não recebe mais nenhuma view de bloqueio — remova a exceção")
        L.append(f"    # {e['name']} (cópia da view \"{b['view']}\" de {b['net']})")
        L.append(f"    access-control: {e['src']}/32 {b['action']}")
        L.append(f"    access-control-view: {e['src']}/32 {VIEW_PREFIX}{e['id']}")
    for e in exc:
        b = base_for(base, e["src"])
        allowed = set(e["domains"])
        L += ["", "view:", f'    name: "{VIEW_PREFIX}{e["id"]}"', f"    view-first: {'yes' if b['first'] else 'no'}"]
        for z, t in b["zones"]:
            if z not in allowed:
                L.append(f'    local-zone: "{z}." {t}')
        for dline in b["data"]:
            L.append(f"    local-data: {dline}")
        for d in e["domains"]:
            L.append(f'    local-zone: "{d}." transparent')
    return "\n".join(L) + "\n"


def diff(old: dict, new: dict) -> List[dict]:
    o = {e["id"]: e for e in (old or EMPTY).get("exceptions", [])}
    n = {e["id"]: e for e in new.get("exceptions", [])}
    ch = [{"op": "ADD", "what": "exceção", "item": n[k]} for k in n if k not in o]
    ch += [{"op": "REMOVE", "what": "exceção", "item": o[k]} for k in o if k not in n]
    ch += [{"op": "CHANGE", "what": "exceção", "item": n[k], "before": o[k]} for k in n if k in o and o[k] != n[k]]
    return ch


def check_loaded(norm: dict, list_zones) -> List[str]:
    """list_zones(view) -> texto de `unbound-control view_list_local_zones <view>`; confere os transparent."""
    probs = []
    for e in norm.get("exceptions", []):
        txt = list_zones(VIEW_PREFIX + e["id"]) or ""
        have = {ln.split()[0].rstrip(".").lower(): ln.split()[1] for ln in txt.splitlines() if len(ln.split()) >= 2}
        for d in e["domains"]:
            if have.get(d) != "transparent":
                probs.append(f"view {VIEW_PREFIX}{e['id']}: {d} não carregou como liberado")
    return probs


def views_summary(base: dict) -> List[dict]:
    out = []
    for net, v in base["vmap"]:
        if v.startswith(VIEW_PREFIX) or v not in base["views"]:
            continue
        vw = base["views"][v]
        out.append({"net": str(net), "view": v, "view_first": vw["first"],
                    "blocked": [z for z, t in vw["zones"] if t in BLOCKING]})
    return out


# ------------------------------------------------------------------ consultas recentes (log do unbound)
_BLK = re.compile(r"^(\w{3} [ \d]\d \d\d:\d\d:\d\d) unbound\[[^\]]+\] info: (\S+?)\.? (\S+) (\d+\.\d+\.\d+\.\d+)@\d+ (\S+?)\.? (\S+) IN$")
_QRY = re.compile(r"^(\w{3} [ \d]\d \d\d:\d\d:\d\d) unbound\[[^\]]+\] info: (\d+\.\d+\.\d+\.\d+) (\S+?)\.? (\S+) IN$")


def recent(lines: Iterable[str], src: str, limit: int = 60) -> dict:
    blocked: Dict[str, dict] = {}
    q, first, last = 0, None, None
    for ln in lines:
        m = _BLK.match(ln)
        if m:
            ts, zone, typ, ip, name = m.group(1), m.group(2), m.group(3), m.group(4), m.group(5).lower()
            first = first or ts
            last = ts
            if ip == src and typ in BLOCKING:
                b = blocked.setdefault(name, {"name": name, "zone": zone.lower(), "type": typ, "count": 0, "last": ts})
                b["count"] += 1
                b["last"] = ts
            continue
        m = _QRY.match(ln)
        if m:
            first = first or m.group(1)
            last = m.group(1)
            if m.group(2) == src:
                q += 1
    items = sorted(blocked.values(), key=lambda b: (-b["count"], b["name"]))[:limit]
    return {"src": src, "queries": q, "blocked": items, "from": first, "to": last}
