"""Read-only data routes (OBSERVED), intelligence, compliance, network ownership, LAB status, VPN dry-run, live SSE."""
from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import shutil
from collections import defaultdict
from typing import Optional

from fastapi import Depends, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from .. import gate, timeutil
from ..accounting import accounting_state, aggregate
from ..compliance import observations
from ..kmod_guard import check_links
from ..prodpath import explain
from ..vpn import dry_run
from .core import Ctx, Problem

CATALOG_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "probe_catalog.json")


class ExplainIn(BaseModel):
    src: str
    dst: str
    proto: str = Field("TCP", regex=r"^(TCP|UDP|ICMP|ICMPV6)\Z")
    dport: int = Field(0, ge=0, le=65535)
    sport: int = Field(40000, ge=0, le=65535)
    in_iface: str = Field(..., regex=r"^[A-Za-z0-9_.@-]{1,15}\Z")
    icmp_type: Optional[str] = Field(None, max_length=40)
    ct_state: str = Field("new", regex=r"^(new|established|related|invalid)\Z")


class VpnDryIn(BaseModel):
    action: str = Field(..., regex=r"^(create|revoke)\Z")
    name: str = Field(..., max_length=64)


def _age(ts):
    try:
        return (timeutil.now() - timeutil.parse(ts)).total_seconds()
    except (TypeError, ValueError):
        return None


_CACHE = {}


def _cached(st, key, ttl, fn):
    import time as _t
    hit = _CACHE.get(key)
    if hit and _t.monotonic() - hit[0] < ttl:
        return hit[1]
    v = fn()
    _CACHE[key] = (_t.monotonic(), v)
    return v


def health(st) -> dict:
    return _cached(st, "health", 5, lambda: _health(st))


def _health(st) -> dict:
    o = st.observed
    subs = {}

    def sub(name, checks):
        """OPERATIONAL | ATTENTION (só avisos) | DEGRADED | CRITICAL | UNKNOWN (nada observado). None ≠ ok."""
        rated = [c for c in checks if not c.get("informational")]
        oks = [c["ok"] for c in rated]
        if any(x is False and c.get("critical") for x, c in zip(oks, rated)):
            state = "CRITICAL"
        elif any(x is False and not c.get("advisory") for x, c in zip(oks, rated)):
            state = "DEGRADED" if name != "manageability" else "ATTENTION"
        elif any(x is False for x in oks):
            state = "ATTENTION"
        elif all(x is None for x in oks):
            state = "UNKNOWN"
        elif any(x is None for x in oks):
            state = "DEGRADED" if name != "manageability" else "ATTENTION"
        else:
            state = "OPERATIONAL"
        subs[name] = {"state": state, "checks": checks}

    nft_age = _age(o.collected_at("nft"))
    ct = o.data("conntrack_stats") or {}
    sysctl = o.data("sysctl") or {}
    try:
        ct_pct = 100 * int(ct.get("count") or 0) / int(sysctl.get("net.netfilter.nf_conntrack_max") or 0)
    except (ValueError, ZeroDivisionError):
        ct_pct = None
    routes = o.data("routes4") or []
    drift = (o.data("drift") or {}).get("state", "UNKNOWN")
    fwd = sysctl.get("net.ipv4.ip_forward")
    links = o.data("links") or []
    # DATA_PLANE_HEALTH: só fatos do plano de dados (encaminhamento, rota, conntrack, enlaces). Ownership/drift NÃO entram aqui.
    up_with_addr = [l for l in links if "UP" in (l.get("flags") or []) and l.get("ifname") != "lo"]
    no_carrier = sorted(l.get("ifname") for l in up_with_addr if "LOWER_UP" not in (l.get("flags") or []) and l.get("ifname"))
    sub("data_plane", [
        {"name": "rota default presente", "ok": any(r.get("dst") == "default" for r in routes) if routes else None, "critical": True,
         "detail": None if routes else "NOT_OBSERVED"},
        {"name": "IPv4 forwarding", "ok": (fwd == "1") if fwd is not None else None, "critical": True, "detail": fwd if fwd is not None else "NOT_OBSERVED"},
        {"name": "conntrack < 90%", "ok": (ct_pct < 90) if ct_pct is not None else None, "detail": f"{round(ct_pct, 1)}%" if ct_pct is not None else "NOT_OBSERVED"},
        {"name": "interfaces administrativamente UP com carrier", "ok": not no_carrier if links else None, "advisory": True,
         "detail": ("sem carrier: " + ", ".join(no_carrier)) if no_carrier else ("ok" if links else "NOT_OBSERVED")}])
    # MANAGEABILITY: o produto consegue gerenciar com segurança? (owners, drift, regras opacas, gate)
    rs = o.ruleset()
    summ = rs.summary() if rs else {}
    ownership = summ.get("ownership")
    sub("manageability", [
        {"name": "firewall com um único gerenciador", "ok": (ownership != "MULTIPLE_MANAGERS") if ownership else None,
         "detail": ownership or "NOT_OBSERVED"},
        {"name": "ruleset igual à baseline aceita", "ok": (drift == "IN_SYNC") if drift != "UNKNOWN" else None, "detail": drift},
        {"name": "regras compreendidas pelo parser", "ok": (summ.get("opaque", 0) == 0) if summ else None,
         "detail": f"{summ.get('opaque')} OPAQUE_UNMANAGED" if summ else "NOT_OBSERVED"},
        {"name": "adoption gate", "ok": None, "detail": "ADOPTION_NOT_AUTHORIZED (OBSERVE_ONLY)", "informational": True}])
    integ = _cached(st, "quick_check", 300, lambda: st.db.conn().execute("PRAGMA quick_check").fetchone()[0])
    sub("control_plane", [{"name": "API", "ok": True}, {"name": "control.db quick_check", "ok": integ == "ok", "detail": integ}])
    ch = o.data("collector_health") or {}
    ch_age = _age(o.collected_at("collector_health"))
    jp = st.journal.pressure()
    sub("observability", [{"name": "ruleset legível (snapshot recente)", "ok": nft_age is not None and nft_age < 300,
                           "detail": f"idade {round(nft_age)} s" if nft_age is not None else "NOT_OBSERVED"},
                          {"name": "collector progredindo", "ok": ch.get("state") == "PROGRESSING" and ch_age is not None and ch_age < 60,
                           "detail": f"{ch.get('state', 'NOT_OBSERVED')} há {ch_age and round(ch_age)} s"},
                          {"name": "journal", "ok": jp == "NORMAL", "detail": jp}])
    hs = st.history.status()
    sub("history", [{"name": "histórico curto (SQLite)", "ok": not hs["shed"], "detail": "analytics shed (reserva de disco)" if hs["shed"] else "ok"},
                    {"name": "ClickHouse", "ok": True, "detail": "DEFERRED_BY_BUDGET"}])
    av = st.audit.verify_incremental()
    sub("security_plane", [{"name": "cadeia de auditoria", "ok": av["ok"], "detail": f"{av['checked']} eventos"}])
    sub("integrations", [{"name": "webhooks/syslog", "ok": True, "detail": "OFF (default)"}])
    order = {"OPERATIONAL": 0, "ATTENTION": 1, "UNKNOWN": 2, "DEGRADED": 2, "CRITICAL": 3}
    # overall NÃO mistura gerenciabilidade: ownership conflict não é falha do plano de dados (item 20)
    overall = max((v["state"] for k, v in subs.items() if k != "manageability"), key=lambda x: order[x])
    return {"overall": overall, "dimensions": {"data_plane": subs["data_plane"]["state"], "manageability": subs["manageability"]["state"],
                                               "observability": subs["observability"]["state"], "control_plane": subs["control_plane"]["state"]},
            "subsystems": subs, "evaluated_at": timeutil.iso()}


def register(app, st, ready, perm):
    o = st.observed

    def need(name):
        d = o.data(name)
        if d is None:
            raise Problem(503, "NOT_OBSERVED", "Dado ainda não coletado", f"collector não produziu '{name}' (telemetria ausente ≠ zero)")
        return d

    @app.get("/api/v1/system/health")
    def sys_health(ctx: Ctx = Depends(ready)):
        return health(st)

    @app.get("/api/v1/system/resources")
    def resources(ctx: Ctx = Depends(perm("system.read"))):
        du = shutil.disk_usage(st.settings.state_dir)
        reserve = max(int(du.total * 0.15), 5 << 30)
        mem = {}
        with open("/proc/meminfo") as f:
            for l in f:
                k, v = l.split(":")
                if k in ("MemTotal", "MemAvailable"):
                    mem[k] = int(v.split()[0]) * 1024
        shed = du.free <= reserve
        cts, sysc = o.data("conntrack_stats") or {}, o.data("sysctl") or {}
        try:
            ct = {"count": int(cts["count"]), "max": int(sysc["net.netfilter.nf_conntrack_max"])}
        except (KeyError, TypeError, ValueError):
            ct = None   # NOT_OBSERVED, never zero
        return {"conntrack": ct, "load": list(os.getloadavg()), "cpus": os.cpu_count(),
                "mem": {"total": mem.get("MemTotal"), "available": mem.get("MemAvailable")},
                "disk": {"total": du.total, "free": du.free, "reserve_bytes": reserve, "within_reserve": not shed},
                "journal": st.journal.status(), "history": st.history.status(),
                "breakers": {"geo_enrichment": "SHED" if shed else "ON", "flow_detail": "SHED" if shed else "ON",
                             "live_streaming": "ON", "analytics": "SHED" if shed else "ON"}}

    # ------------------------------------------------------------------ observed
    @app.get("/api/v1/observed/interfaces")
    def interfaces(ctx: Ctx = Depends(perm("network.read"))):
        need("links")
        return {"source": "OBSERVED", "collected_at": o.collected_at("links"), "items": o.interfaces()}

    @app.get("/api/v1/observed/routes")
    def routes(ctx: Ctx = Depends(perm("routing.read"))):
        def _fam(listed, r):   # a família vem do endereço (dst/gateway/prefsrc), não da lista de origem
            addr = " ".join(str(r.get(k) or "") for k in ("dst", "gateway", "prefsrc"))
            return 6 if ":" in addr else 4 if any(ch.isdigit() for ch in addr) else listed
        items = [{"family": _fam(fam, r), "table": r.get("table", "main"), "dst": r.get("dst"), "gateway": r.get("gateway"),
                  "dev": r.get("dev"), "proto": r.get("protocol"), "metric": r.get("metric"), "type": r.get("type", "unicast"),
                  "scope": r.get("scope"), "prefsrc": r.get("prefsrc"), "flags": r.get("flags", [])}
                 for fam, name in ((4, "routes4"), (6, "routes6")) for r in (need(name) or [])]
        seen = set()
        items = [x for x in items if not ((k := (x["family"], str(x["table"]), x["dst"], x["gateway"], x["dev"], x["metric"])) in seen or seen.add(k))]
        rules = [{"family": fam, "priority": r.get("priority"),
                  "selector": {k: r[k] for k in ("src", "fwmark", "fwmask", "iif", "oif") if k in r},
                  "action": r.get("action", "lookup"), "table": r.get("table")}
                 for fam, name in ((4, "rules4"), (6, "rules6")) for r in (need(name) or [])]
        return {"source": "OBSERVED", "collected_at": o.collected_at("routes4"), "items": items, "rules": rules}

    @app.get("/api/v1/observed/ruleset")
    def ruleset(ctx: Ctx = Depends(perm("policy.read"))):
        rs = o.ruleset()
        if rs is None:
            raise Problem(503, "NOT_OBSERVED", "Ruleset ainda não coletado")
        d = rs.to_dict()
        for t in d["tables"]:
            t["chains"] = [{**c, "rules": [{k: v for k, v in r.items() if k not in ("raw", "conds", "statements")} for r in c["rules"]]}
                           for c in t["chains"].values()]
        return {"source": "OBSERVED", "collected_at": o.collected_at("nft"), **d}

    @app.get("/api/v1/observed/nat")
    def nat(ctx: Ctx = Depends(perm("nat.read"))):
        rs = o.ruleset()
        if rs is None:
            raise Problem(503, "NOT_OBSERVED", "Ruleset ainda não coletado")
        items = []
        for t in rs.tables:
            for c in t.chains.values():
                for r in c.rules:
                    if r.nat or (r.status == "OPAQUE_UNMANAGED" and c.type == "nat"):
                        items.append({"table": t.name, "family": t.family, "chain": c.name, "hook": c.hook, "prio": c.prio,
                                      "kind": (r.nat or {}).get("kind", "OPAQUE").upper(), "match": r.source_syntax,
                                      "translate": {k: v for k, v in (r.nat or {}).items() if k != "kind"}, "owner": t.manager,
                                      "status": r.status, "packets": (r.counter or {}).get("packets")})
        return {"source": "OBSERVED", "items": items}

    @app.get("/api/v1/observed/nat/view")
    def nat_view_ep(ctx: Ctx = Depends(perm("nat.read"))):
        """NAT operacional: publicações (DNAT/REDIRECT), saída (SNAT/MASQUERADE), hairpin e destino efetivo
        observado no conntrack quando a regra é opaca. Somente leitura."""
        rs = o.ruleset()
        if rs is None:
            raise Problem(503, "NOT_OBSERVED", "Ruleset ainda não coletado")
        from .. import nat_view, rule_hits
        from ..rules_view import build
        at = o.collected_at("nft")
        rules = _cached(st, f"fwview:{at}", 300, lambda: build(rs))["rules"]
        data = nat_view.build(rules, o.data("conntrack"), o.data("addresses"))
        hits = (o.data("rule_hits") or {}).get("rules")
        now = __import__("time").time()
        for x in data["inbound"] + data["outbound"] + data["structural"]:
            x.update(rule_hits.classify(hits.get(x["id"]), now) if hits is not None and x["counter_present"]
                     else {"usage": "NO_COUNTER" if not x["counter_present"] else "NOT_OBSERVED", "last_hit": None, "observed_s": None})
        return {"source": "OBSERVED", "collected_at": at, "conntrack_at": o.collected_at("conntrack"), "accounting": _acct(), **data,
                "note": "Conexões = amostra do conntrack (tupla original × resposta). Destino de regra opaca só é mostrado quando observado."}

    @app.get("/api/v1/observed/sessions")
    def sessions(limit: int = 100, offset: int = 0, q: Optional[str] = None, protocol: Optional[str] = None,
                 nat: Optional[bool] = None, ctx: Ctx = Depends(perm("sessions.read"))):
        data = need("conntrack")
        items = data
        if protocol:
            items = [x for x in items if x["protocol"] == protocol.lower()]
        if nat is not None:
            items = [x for x in items if bool(x["nat"]) == nat]
        if q:
            ql = q.lower()[:64]
            items = [x for x in items if ql in " ".join(str(x.get(k) or "") for k in ("src", "dst", "sport", "dport")).lower()]
        limit = max(1, min(limit, 500))
        return {"source": "OBSERVED", "collected_at": o.collected_at("conntrack"), "total": len(items), "accounting": _acct(),
                "items": items[offset:offset + limit], "note": "amostra do snapshot (cadência lenta, limitada); UDP não tem estado TCP"}

    @app.get("/api/v1/observed/firewall")
    def firewall_view(ctx: Ctx = Depends(perm("policy.read"))):
        """Visão operacional (ordem de avaliação, decomposição humana, políticas efetivas, sets). Somente leitura."""
        rs = o.ruleset()
        if rs is None:
            raise Problem(503, "NOT_OBSERVED", "Ruleset ainda não coletado", "collector não produziu 'nft' (ausente ≠ vazio)")
        from ..rules_view import build
        at = o.collected_at("nft")
        data = _cached(st, f"fwview:{at}", 300, lambda: build(rs))
        try:   # /proc/modules é legível sem privilégio; NÃO executamos `ipset` (poderia autocarregar o módulo, INC-001)
            with open("/proc/modules") as f:
                ipset = "in_use" if any(l.split(" ", 1)[0] == "ip_set" for l in f) else "not_loaded"
        except OSError:
            ipset = None
        from .. import rule_hits
        hits = (o.data("rule_hits") or {}).get("rules")
        now = __import__("time").time()
        rules = [{**r, "chain_order": r["order"], **(rule_hits.classify(hits.get(r["id"]), now) if hits is not None and r["counter_present"]
                                                   else {"usage": "NO_COUNTER" if not r["counter_present"] else "NOT_OBSERVED", "last_hit": None, "observed_s": None})}
                 for r in data["rules"]]
        return {"source": "OBSERVED", "collected_at": at, "mode": "OBSERVE_ONLY", "ipset": ipset or "NOT_OBSERVED", **data, "rules": rules,
                "usage_basis": {"unused_min_s": rule_hits.UNUSED_MIN_S, "resolution_s": 60,
                                "note": "UNUSED = contador sem aumento por ≥ 24 h de observação contínua; último hit = ciclo do coletor em que o contador aumentou"}}

    @app.get("/api/v1/observed/network")
    def network_view(ctx: Ctx = Depends(perm("network.read"))):
        """Zonas/WANs/redes internas INFERIDAS do estado observado (com evidência). Somente leitura."""
        from ..network_view import build as net_build
        from ..rules_view import build as fw_build
        rs = o.ruleset()
        rules = fw_build(rs)["rules"] if rs else []
        ifs = [dict(i) if isinstance(i, dict) else i.__dict__ for i in (o.interfaces() or [])]
        routes = o.data("routes4") or []
        lw = o.data("link_watch") or {"present": False}
        data = net_build(ifs, routes, rules, o.data("listeners_udp"), o.data("services") or {}, lw, lw.get("cron_refs"), o.data("net_daemons"))
        neigh = o.data("neighbors")
        for w in data.get("wans", []) + data.get("unassigned", []):
            # evidência PASSIVA do gateway: entrada ARP do kernel (sem ping, sem tráfego gerado pelo produto)
            if neigh is None or not w.get("gateway"):
                w["gateway_neighbor"] = None
                continue
            e = next((n for n in neigh if n.get("dst") == w["gateway"] and n.get("dev") == w["interface"]), None)
            w["gateway_neighbor"] = {"state": (e.get("state") or ["UNKNOWN"])[0] if e else "ABSENT", "mac": e.get("lladdr") if e else None}
        return {"source": "OBSERVED", "collected_at": o.collected_at("routes4"), **data}

    @app.get("/api/v1/observed/protection")
    def protection(ctx: Ctx = Depends(perm("security.read"))):
        """Só métricas reais: conntrack, contadores do conntrack (acumulados desde o boot), erros/drops por interface,
        regras de bloqueio com contador e banimentos do fail2ban presentes no ruleset. Sem 'under attack' inventado."""
        sysctl = o.data("sysctl") or {}
        cts = o.data("conntrack_stats") or {}
        try:
            ct = {"count": int(cts["count"]), "max": int(sysctl["net.netfilter.nf_conntrack_max"])}
            ct["pct"] = round(100 * ct["count"] / ct["max"], 2)
        except (KeyError, TypeError, ValueError, ZeroDivisionError):
            ct = None
        counters = {k: cts.get(k) for k in ("invalid", "drop", "early_drop", "insert_failed", "error", "search_restart")}
        ifs = []
        for l in o.data("links") or []:
            st64 = l.get("stats64") or {}
            rx, tx = st64.get("rx") or {}, st64.get("tx") or {}
            if l.get("ifname") == "lo":
                continue
            ifs.append({"interface": l.get("ifname"), "rx_errors": rx.get("errors"), "tx_errors": tx.get("errors"), "rx_dropped": rx.get("dropped"),
                        "tx_dropped": tx.get("dropped"), "rx_crc": rx.get("crc_errors"), "rx_missed": rx.get("missed_errors")})
        rs = o.ruleset()
        drop_rules, bans = [], []
        if rs:
            from ..rules_view import build as fw_build
            view = fw_build(rs)
            drop_rules = sorted([{k: r[k] for k in ("id", "table", "chain", "order", "action", "src", "iif", "dport", "ct_state", "packets", "bytes", "comment")}
                                 for r in view["rules"] if r["action"] in ("DROP", "REJECT") and r["counter_present"]],
                                key=lambda r: -(r["packets"] or 0))[:15]
            for t in rs.tables:
                for c in t.chains.values():
                    if c.name.startswith("f2b-"):
                        for r in c.rules:
                            src = [str(x.value) for x in r.conds if x.field in ("saddr4", "saddr6")]
                            if src and r.verdict in ("drop", "reject") or (src and any("REJECT" in str(st) for st in r.statements)):
                                bans.append({"jail": c.name[4:], "ip": src[0]})
        return {"source": "OBSERVED", "collected_at": o.collected_at("conntrack_stats"), "conntrack": ct, "conntrack_counters": counters,
                "counters_note": "acumulados desde o boot (conntrack -S); não são taxa", "interfaces": ifs, "drop_rules": drop_rules,
                "fail2ban_bans": bans,
                "fail2ban_note": None if bans else "Nenhuma chain f2b-* no ruleset: nenhum banimento ativo (o fail2ban cria a chain no primeiro banimento).",
                "threat_classification": "NOT_ENABLED",
                "threat_note": "Classificação de ameaça/ataque não habilitada: nenhum estado 'sob ataque' é inferido."}

    @app.get("/api/v1/observed/qos")
    def qos(ctx: Ctx = Depends(perm("network.read"))):
        """tc qdisc observado por interface (com estatísticas). class/filter exigem listagem por interface: NOT_OBSERVED."""
        by: dict = {}
        for q in o.data("tc") or []:
            by.setdefault(q.get("dev"), []).append({k: q.get(k) for k in ("kind", "handle", "parent", "root", "options", "bytes", "packets", "drops",
                                                                          "overlimits", "requeues", "backlog", "qlen")})
        ifaces = [{"interface": d, "qdiscs": qs, "shaping": any(x["kind"] in ("htb", "hfsc", "cake", "tbf", "cbq") for x in qs),
                   "default_only": all(x["kind"] in ("noqueue", "fq_codel", "pfifo_fast", "mq", "fq") for x in qs)} for d, qs in sorted(by.items()) if d != "lo"]
        per = o.data("tc_perif")
        if isinstance(per, dict) and per:
            for i in ifaces:
                row = per.get(i["interface"]) or {}
                i["classes"] = row.get("classes")          # None = falha de leitura (UNKNOWN), [] = observado vazio
                i["filters"] = (row.get("filters") or []) + (row.get("ingress_filters") or []) if row.get("filters") is not None else None
                i["errors"] = row.get("errors") or []
            seen = [i for i in ifaces if i.get("classes") is not None and i.get("filters") is not None]
            st = "OBSERVED" if len(seen) == len(ifaces) else ("PARTIAL" if seen else "UNKNOWN")
            nc = sum(len(i["classes"]) for i in seen)
            nf = sum(len(i["filters"]) for i in seen)
            note = (f"tc class/filter lidos por interface ({len(seen)}/{len(ifaces)}): {nc} classes, {nf} filtros."
                    + (" Nenhuma classe ou filtro configurado — o tráfego usa apenas a fila padrão do kernel." if nc == 0 and nf == 0 else ""))
            return {"source": "OBSERVED", "collected_at": o.collected_at("tc"), "perif_collected_at": o.collected_at("tc_perif"), "interfaces": ifaces,
                    "classes": st, "filters": st, "class_count": nc, "filter_count": nf, "note": note}
        return {"source": "OBSERVED", "collected_at": o.collected_at("tc"), "interfaces": ifaces,
                "classes": "NOT_OBSERVED", "filters": "NOT_OBSERVED",
                "note": "Coleta de tc class/filter ainda não executou neste host (aguardando o ciclo do coletor); nada é inventado."}

    @app.get("/api/v1/observed/ownership")
    def ownership(ctx: Ctx = Depends(perm("policy.read"))):
        rs = o.ruleset()
        summ = rs.summary() if rs else {}
        return {"source": "OBSERVED", "classification": summ.get("ownership", "UNKNOWN"), "conflict": summ.get("conflict"),
                "managers": summ.get("owners", []), "shared_hooks": summ.get("shared_hooks", {}),
                "dormant": ["nftables.service (/etc/nftables.conf com flush ruleset)", "ufw.service (ENABLED=no)",
                            "atualiza-ip-publico.sh (mooo_nat inexistente)", "link-watch-inframais.sh (não agendado)"]}

    @app.get("/api/v1/history/traffic")
    def history_traffic(hours: int = 1, iface: Optional[str] = None, ctx: Ctx = Depends(perm("network.read"))):
        """Histórico de tráfego (até 7 dias, retenção do history.db) agregado em baldes: média e pico."""
        if iface is not None and not __import__("re").match(r"^[A-Za-z0-9._@-]{1,15}$", iface):
            raise Problem(422, "VALIDATION", "interface inválida")
        try:
            return {"source": "OBSERVED", **st.history.traffic_history(hours, iface)}
        except ValueError as e:
            raise Problem(422, "VALIDATION", str(e))

    @app.get("/api/v1/history/traffic/all")
    def history_traffic_all(hours: int = 1, ctx: Ctx = Depends(perm("network.read"))):
        try:
            return {"source": "OBSERVED", **st.history.traffic_history_all(hours)}
        except ValueError as e:
            raise Problem(422, "VALIDATION", str(e))

    @app.get("/api/v1/observed/writers")
    def writers(ctx: Ctx = Depends(perm("policy.read"))):
        """Quem escreve no netfilter, por PROCESSO (NETFILTER_CFG do kernel via auditd) + sockets netlink-netfilter abertos.
        A atribuição por nome de tabela/chain continua como INFERRED, lado a lado, para tabelas sem alteração na janela."""
        from ..audit_writers import summarize
        raw = o.data("nf_writers")
        rs = o.ruleset()
        owners = [{"table": t.name, "family": t.family, "owner": t.owner, "manager": t.manager, "basis": "INFERRED (nome da tabela/chain)"}
                  for t in (rs.tables if rs else [])]
        tables = sorted({x["table"] for x in owners})
        if not isinstance(raw, dict) or "events" not in raw:
            return {"source": "NOT_OBSERVED", "collected_at": o.collected_at("nf_writers"), "tables": [], "netlink_holders": [],
                    "inferred": owners, "note": "Coleta de auditoria do netfilter ainda não executou (ciclo de 5 min)."}
        out = summarize(raw["events"], raw.get("holders") or [], tables)
        inferred = {}
        for x in owners:
            inferred.setdefault(x["table"], x)
        for t in out["tables"]:
            t["inferred"] = inferred.get(t["table"])
        return {"source": "OBSERVED", "collected_at": o.collected_at("nf_writers"), "audit_log_readable": raw.get("audit_log_readable"),
                **out, "note": "Escritores vêm do kernel (NETFILTER_CFG): processo, executável, quem lançou (serviço ou sessão de login). "
                               "Tabelas sem alteração na janela do audit mantêm a atribuição INFERRED por nome."}

    @app.get("/api/v1/observed/drift")
    def drift(ctx: Ctx = Depends(perm("policy.read"))):
        """Estado vs baseline + grupos deduplicados (o quê, quem, esperado?, antes/depois, ocorrências)."""
        d = o.data("drift") or {"state": "UNKNOWN"}
        groups = []
        for name in ("drift_state", "drift_routes_state"):
            for g in ((o.data(name) or {}).get("groups") or {}).values():
                groups.append({**g, "scope": g.get("scope") or ("routing" if name == "drift_routes_state" else "ruleset")})
        groups.sort(key=lambda g: g.get("last_seen") or "", reverse=True)
        legacy = [e for e in st.history.events(2000) if e["kind"] == "config.drift" and "current" in e["data"]]
        current = {sc: (o.data(n) or {}).get("last_hash") for sc, n in (("ruleset", "drift_state"), ("routing", "drift_routes_state"))}
        baseline = {sc: (o.data(n) or {}).get("baseline_hash") for sc, n in (("ruleset", "drift_state"), ("routing", "drift_routes_state"))}
        return {"source": "OBSERVED", "collected_at": o.collected_at("drift"), **d, "groups": groups, "current": current, "baseline": baseline,
                "legacy_hash_only_events": {"count": len(legacy), "first": legacy[-1]["ts"] if legacy else None, "last": legacy[0]["ts"] if legacy else None,
                                            "note": "eventos anteriores ao motor de drift (≤ 0.1.11): só hash, sem diff; repetidos a cada ciclo"}}

    @app.get("/api/v1/logs/host")
    def host_logs(unit: Optional[str] = None, max_priority: Optional[int] = None, since_minutes: Optional[int] = None,
                  before_us: Optional[int] = None, q: Optional[str] = None, boot: Optional[str] = None, limit: int = 200,
                  ctx: Ctx = Depends(perm("system.read"))):
        """journald do host (READ ONLY) a partir do ring limitado do coletor; paginação por before_us."""
        from .. import hostlog
        if max_priority is not None and not 0 <= max_priority <= 7:
            raise Problem(422, "VALIDATION", "max_priority deve estar entre 0 e 7")
        if since_minutes is not None and not 1 <= since_minutes <= 7 * 24 * 60:
            raise Problem(422, "VALIDATION", "since_minutes entre 1 e 10080")
        import time as _t
        since_us = int((_t.time() - since_minutes * 60) * 1e6) if since_minutes else None
        r = hostlog.query(st.settings.observed_dir, unit=unit, max_priority=max_priority, since_us=since_us, before_us=before_us,
                          text=q, boot=boot, limit=limit)
        return {"source": "OBSERVED", "window": "ring do coletor (janelas de 3 min a cada ciclo; ≤ 8 MiB)", **r}

    @app.get("/api/v1/logs/host/units")
    def host_log_units(ctx: Ctx = Depends(perm("system.read"))):
        from .. import hostlog
        return {"items": hostlog.units(st.settings.observed_dir)}

    @app.get("/api/v1/observability/collector-errors")
    def collector_errors(ctx: Ctx = Depends(perm("system.read"))):
        """collector.error agrupado por causa, com status RESOLVED/ACTIVE/UNKNOWN e explicação (não apaga histórico)."""
        from ..timeutil import now as _now
        evs = [e for e in st.history.events(5000) if e["kind"] == "collector.error"]
        groups: dict = {}
        for e in evs:
            key = (e["data"].get("op") or "geral", e["data"].get("error", "")[:120])
            g = groups.setdefault(key, {"op": key[0], "error": key[1], "count": 0, "first": e["ts"], "last": e["ts"]})
            g["count"] += 1
            g["first"] = min(g["first"], e["ts"])
            g["last"] = max(g["last"], e["ts"])
        ch = o.data("collector_health") or {}
        out = []
        for g in groups.values():
            age = _age(g["last"])
            status = "ACTIVE" if age is not None and age < 600 else "RESOLVED" if age is not None and age > 3600 and ch.get("state") == "PROGRESSING" else "UNKNOWN"
            expl = None
            if "Permission denied" in g["error"]:
                expl = "Ocorreu antes/durante a instalação 0.1.3 (diretórios/permissões do runtime ainda não criados por tmpfiles); não recorre desde então."
            elif "failed: -9" in g["error"]:
                expl = "Falso erro: o helper matava o processo filho após ler a saída completa (rc=-9). Corrigido no helper em 0.1.7 (só mata em truncamento/timeout)."
            out.append({**g, "status": status, "explanation": expl or "Causa não determinada automaticamente; ver journal do fw-control-collector no horário."})
        out.sort(key=lambda g: g["last"], reverse=True)
        return {"items": out, "collector_state": ch.get("state", "NOT_OBSERVED")}

    @app.get("/api/v1/observed/vpn")
    def vpn(ctx: Ctx = Depends(perm("vpn.read"))):
        from ..vpn_view import build as vpn_build
        full = vpn_build(o.data("openvpn_status"), o.data("openvpn_index"), o.data("openvpn_ca"), o.data("openvpn_crl"),
                         o.data("openvpn_server"), (o.data("services") or {}).get("openvpn-server@infra.service"))
        return {"source": "OBSERVED", "collected_at": o.collected_at("openvpn_status"), "view": full,
                "collected": {k: o.collected_at(k) for k in ("openvpn_status", "openvpn_index", "openvpn_ca", "openvpn_crl", "openvpn_server")},
                "openvpn": {"clients": (o.data("openvpn_status") or {}).get("clients", []),
                            "certificates": o.data("openvpn_index", [])},
                "procedure": "mooo-vpn (easy-rsa 3, PKI /etc/openvpn/infra-pki)", "gate": "VPN_CLIENT_LIFECYCLE=NOT_AUTHORIZED"}

    @app.post("/api/v1/observed/explain")
    def explain_prod(body: ExplainIn, ctx: Ctx = Depends(perm("policy.read"))):
        rs, net = o.ruleset(), o.net()
        if rs is None or net is None:
            raise Problem(503, "NOT_OBSERVED", "Snapshot indisponível")
        try:
            s_ip, d_ip = ipaddress.ip_address(body.src), ipaddress.ip_address(body.dst)
        except ValueError:
            raise Problem(422, "VALIDATION", "IP inválido")
        if s_ip.version != d_ip.version:
            raise Problem(422, "VALIDATION", "Origem e destino de famílias diferentes")
        r = explain(rs, net, body.src, body.dst, body.proto, dport=body.dport, sport=body.sport, in_iface=body.in_iface,
                    icmp_type=body.icmp_type, ct_state=body.ct_state)
        return {"source": "OBSERVED", "kernel_touched": False, **r}

    # ------------------------------------------------------------------ intelligence / topology
    def _acct():
        return accounting_state(o.data("sysctl"), o.data("conntrack"))

    def _rank_meta(acct, metric):
        """metric pedido x disponível: 'bytes' sem accounting cai para 'sessions' com aviso explícito."""
        if metric not in ("sessions", "bytes"):
            raise Problem(422, "VALIDATION", "metric deve ser sessions|bytes")
        effective = "bytes" if metric == "bytes" and acct["bytes_available"] else "sessions"
        return {"metric_requested": metric, "metric": effective,
                "metrics_available": ["sessions", "bytes"] if acct["bytes_available"] else ["sessions"],
                "accounting": acct, "warning": acct["message"]}

    @app.get("/api/v1/observed/accounting")
    def accounting(ctx: Ctx = Depends(perm("intel.read"))):
        return {"source": "OBSERVED", "collected_at": o.collected_at("sysctl"), **_acct()}

    @app.get("/api/v1/intel/top")
    def top(by: str = "src", metric: str = "sessions", ctx: Ctx = Depends(perm("intel.read"))):
        f = {"src": lambda c: c["src"], "dst": lambda c: c["dst"], "dport": lambda c: f'{c["protocol"]}/{c["dport"]}' if c["dport"] else None,
             "protocol": lambda c: c["protocol"]}.get(by)
        if not f:
            raise Problem(422, "VALIDATION", "by deve ser src|dst|dport|protocol")
        ct = need("conntrack")
        acct = _acct()
        meta = _rank_meta(acct, metric)
        items = aggregate(ct, f, 50, acct["bytes_available"])
        if meta["metric"] == "sessions":
            items.sort(key=lambda r: (-r["sessions"], r["key"]))
        return {"source": "OBSERVED", "collected_at": o.collected_at("conntrack"), "by": by, **meta, "items": items}

    @app.get("/api/v1/intel/asn")
    def asn(ctx: Ctx = Depends(perm("intel.read"))):
        if not st.asn.available:
            return {"dataset": "AUSENTE", "items": [], "note": "forneça /var/lib/fw-control/datasets/ip2asn-combined.tsv (iptoasn.com, PDDL)"}
        ct, acct = need("conntrack"), _acct()
        meta = {}

        def k(c):
            info = st.asn.lookup(c["dst"])
            if info:
                meta[info["asn"]] = info
                return info["asn"]
            return None
        rows = aggregate(ct, k, 50, acct["bytes_available"])
        return {"dataset": "ip2asn", **_rank_meta(acct, "sessions"),
                "items": [{"asn": r["key"], "org": meta[r["key"]]["org"], "country": meta[r["key"]]["country"],
                           "sessions": r["sessions"], "bytes": r["bytes"]} for r in rows]}

    @app.get("/api/v1/intel/geo")
    def geo(ctx: Ctx = Depends(perm("intel.read"))):
        if not st.asn.available:
            return {"approximate": True, "dataset": "AUSENTE", "items": []}
        ct, acct = need("conntrack"), _acct()

        def k(c):
            info = st.asn.lookup(c["dst"])
            return info["country"] if info and info["country"] not in ("None", "") else None
        rows = aggregate(ct, k, 300, acct["bytes_available"])
        return {"approximate": True, "dataset": "ip2asn (país do registro do ASN)", "modes_available": ["TOTAL"],
                **_rank_meta(acct, "sessions"),
                "items": [{"country": r["key"], "sessions": r["sessions"], "bytes": r["bytes"]} for r in rows]}

    @app.get("/api/v1/topology")
    def topology(ctx: Ctx = Depends(perm("network.read"))):
        ifs = o.interfaces()
        routes4 = o.data("routes4") or []
        wan = next((r.get("dev") for r in routes4 if r.get("dst") == "default"), None)
        nodes = [{"id": "internet", "type": "internet", "label": "Internet", "data": {}},
                 {"id": "fw", "type": "firewall", "label": os.uname().nodename, "data": {"mode": gate.PRODUCT_MODE}}]
        edges = []
        for i in ifs:
            if i["name"] == "lo":
                continue
            role = "WAN" if i["name"] == wan else "VPN" if i["name"].startswith(("tun", "tailscale", "wg")) else \
                "VLAN" if i["kind"] == "vlan" else "LAN" if i["ipv4"] else "UNUSED"
            nid = f"if:{i['name']}"
            health = "UP" if i["state"] in ("UP", "UNKNOWN") else "DOWN"
            nodes.append({"id": nid, "type": "interface", "label": i["name"],
                          "data": {"role": role, "state": i["state"], "ipv4": i["ipv4"], "health": health}})
            e = {"bps": (i["rx_bps"] or 0) + (i["tx_bps"] or 0) if i["rx_bps"] is not None else None,
                 "pps": (i["rx_pps"] or 0) + (i["tx_pps"] or 0) if i["rx_pps"] is not None else None,
                 "drops": i["rx_dropped"], "health": health}
            edges.append({"id": f"e:{i['name']}", "source": "fw", "target": nid, "data": e})
            if role == "WAN":
                edges.append({"id": "e:internet", "source": "internet", "target": nid, "data": e})
        return {"source": "OBSERVED", "nodes": nodes, "edges": edges}

    # ------------------------------------------------------------------ compliance / observability / forensics
    @app.get("/api/v1/compliance/observations")
    def comp(ctx: Ctx = Depends(perm("compliance.read"))):
        return {"source": "OBSERVED", "auto_remediation": False, "items": observations(o)}

    @app.get("/api/v1/compliance/matrix")
    def matrix(ctx: Ctx = Depends(perm("compliance.read"))):
        p = os.path.join(os.path.dirname(__file__), "..", "data", "standards.json")
        try:
            with open(p) as f:
                return json.load(f)
        except FileNotFoundError:
            raise Problem(503, "NOT_AVAILABLE", "Matriz não gerada")

    @app.get("/api/v1/observability/journal")
    def journal(ctx: Ctx = Depends(perm("system.read"))):
        return {"journal": st.journal.status(), "history": st.history.status(), "gaps": st.journal.gaps(100) + st.history.gaps(100)}

    @app.get("/api/v1/forensics/timeline")
    def timeline(limit: int = 200, ctx: Ctx = Depends(perm("audit.read"))):
        limit = max(1, min(limit, 1000))
        items = [{"ts": r["ts"], "kind": "audit", "source": r["actor"], "summary": f'{r["action"]} {r["target"] or ""} → {r["result"]}',
                  "data": {"reason": r["reason"]}} for r in
                 st.db.conn().execute("SELECT ts, actor, action, target, result, reason FROM audit ORDER BY id DESC LIMIT ?", (limit,))]
        items += [{"ts": e["ts"], "kind": e["kind"], "source": "collector", "summary": e["kind"], "data": e["data"]} for e in st.history.events(limit)]
        items += [{"ts": g["ts"], "kind": "INGEST_GAP", "source": g["consumer"], "summary": g["reason"], "data": {}} for g in st.journal.gaps(limit)]
        return {"items": sorted(items, key=lambda x: x["ts"], reverse=True)[:limit]}

    # ------------------------------------------------------------------ network ownership / LAB / VPN / catalog
    @app.get("/api/v1/network/ownership")
    def net_owner(ctx: Ctx = Depends(perm("network.read"))):
        r4 = o.data("routes4") or []
        protos = sorted({(r.get("protocol") or "kernel") for r in r4})
        owners = []
        if any(r.get("protocol") == "dhcp" for r in r4):
            owners.append("DHCP via systemd-networkd (rota default da WAN)")
        if any(str(r.get("table")) == "52" for r in r4):
            owners.append("tailscaled (tabela 52 + ip rules 5210-5270)")
        owners += ["kernel (rotas conectadas)", "openvpn (tun0, conectada)", "inframais-rede.service (IP da LAN + VLANs em runtime)"]
        return {"source": "OBSERVED", "network_manager": "NETPLAN_NETWORKD (enp3s0, enp1s0) + CUSTOM (enp4s0, VLANs 20/30)",
                "classification": "MULTIPLE_MANAGERS", "conflict": "NETWORK_OWNERSHIP_CONFLICT (sem adapter de escrita)",
                "routing_owners": owners, "route_protocols": protos,
                "dormant": ["link-watch-inframais.sh (failover dual-WAN; altera rota default e ip rule)"]}

    @app.get("/api/v1/network/probe-catalog")
    def catalog(ctx: Ctx = Depends(perm("network.read"))):
        with open(CATALOG_PATH) as f:
            return json.load(f)

    @app.get("/api/v1/lab/status")
    def lab_status(ctx: Ctx = Depends(perm("lab.read"))):
        ok, missing = check_links(["veth"])
        return {"available": False, "reason": "HS-1: módulo veth não carregado (carregar exige autorização)" if not ok else
                "broker-write de LAB não instalado neste host", "missing_modules": missing,
                "hard_stops": ["HS-1 veth", "HS-2 build frontend", "HS-3 usuários/instalação/serviços"],
                "external_lab": "NOT AVAILABLE → PENDING_EXTERNAL_LAB (carga, proteção, RFC 9411, SD-WAN real)"}

    @app.post("/api/v1/vpn/dry-run")
    def vpn_dry(body: VpnDryIn, ctx: Ctx = Depends(perm("vpn.read"))):
        try:
            res = dry_run(body.action, body.name, o.data("openvpn_index", []) or [])
        except ValueError as e:
            raise Problem(422, "VALIDATION", str(e))
        st.audit.write(ctx.username, "vpn.dry_run", "SUCCESS", target=res["cn"], after={"action": body.action, "executed": False},
                       source_ip=ctx.ip)
        return res

    # ------------------------------------------------------------------ live (SSE, bounded aggregate)
    live_conns = defaultdict(int)

    @app.get("/api/v1/live")
    async def live(request: Request, ctx: Ctx = Depends(perm("dashboard.read"))):
        from starlette.concurrency import run_in_threadpool
        if live_conns[ctx.username] >= 3 or sum(live_conns.values()) >= 20:
            raise Problem(429, "TOO_MANY_STREAMS", "Limite de conexões ao vivo atingido", extra={"retry_after": 30})
        live_conns[ctx.username] += 1

        async def gen():
            try:
                for _ in range(150):                      # ~5 min, then client reconnects (bounded)
                    if await request.is_disconnected():
                        break
                    h = await run_in_threadpool(health, st)   # never block the event loop (review #7)
                    payload = {"ts": timeutil.iso(), "overall": h["overall"],
                               "subsystems": {k: v["state"] for k, v in h["subsystems"].items()},
                               "rates": o.data("rates") or None, "conntrack": o.data("conntrack_stats") or None,
                               "drift": (o.data("drift") or {}).get("state", "UNKNOWN"),
                               "telemetry": "LIVE" if h["subsystems"]["observability"]["state"] == "OPERATIONAL" else "DEGRADED"}
                    yield f"event: snapshot\ndata: {json.dumps(payload, default=str)}\n\n"
                    await asyncio.sleep(2)
            finally:
                live_conns[ctx.username] -= 1
        return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-store"})
