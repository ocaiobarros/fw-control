"""fw-control-apply-helper — aplica as regras gerenciadas pelo painel no firewall de PRODUÇÃO.

Autorizado pelo owner em 2026-12-02 ("pode seguir com a escrita no firewall"), com as condições:
  * escreve SÓ nas chains do produto (fwc_input / fwc_forward + desvio fwc:hook) e na tabela ip fwcontrol;
    nunca altera regras dos scripts da InfraMais, do Tailscale ou das VPNs;
  * valida antes (guarda de módulos do kernel — INC-001 — e `nft -c`); aplica numa transação única;
  * toda aplicação nasce PENDENTE e é desfeita sozinha em 120 s por um temporizador systemd independente
    (systemd-run), a menos que seja confirmada — funciona mesmo se a API, o painel ou este helper caírem.

AF_UNIX (socket activation), peer validado por SO_PEERCRED. Ops: status | plan | apply | confirm | rollback.
CLI (só root, chamada pelo systemd): `rollback <tx>` (temporizador) e `reapply` (após o inframais-rede recriar as tabelas).
"""
from __future__ import annotations

import fcntl
import json
import os
import re
import socket
import struct
import subprocess
import sys
import time
import uuid
from contextlib import contextmanager
from typing import Callable, Dict, List, Optional

import ipaddress

from . import dnsexc, managed, routing
from .kmod_guard import check_ruleset

STATE = os.environ.get("FWC_APPLY_STATE", "/var/lib/fw-control-apply")
NFT = os.environ.get("FWC_NFT", "/usr/sbin/nft")
DNS_DIR = os.environ.get("FWC_DNS_DIR", "/etc/unbound/unbound.conf.d")
DNS_MAIN = os.environ.get("FWC_DNS_MAIN", "/etc/unbound/unbound.conf")
DNS_LOG = os.environ.get("FWC_DNS_LOG", "/var/lib/unbound/consultas.log")
IP_RE = re.compile(r"^\d{1,3}(\.\d{1,3}){3}$")
CONFIRM_S = 120
TX_RE = re.compile(r"^[a-f0-9]{12}$")
AUTHOR_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
Runner = Callable[[List[str], Optional[str]], subprocess.CompletedProcess]


def _run(argv: List[str], stdin: Optional[str] = None) -> subprocess.CompletedProcess:
    return subprocess.run(argv, input=stdin, capture_output=True, text=True, timeout=30)


class Helper:
    def __init__(self, runner: Runner = _run, state: str = STATE, ifaces: Optional[Callable[[], set]] = None,
                 kmod=check_ruleset, now=time.time, dns_dir: str = DNS_DIR, dns_main: str = DNS_MAIN, dns_log: str = DNS_LOG):
        self.run, self.dir, self.kmod, self.now = runner, state, kmod, now
        self.dns_dir, self.dns_main, self.dns_log = dns_dir, dns_main, dns_log
        self.ifaces = ifaces or (lambda: set(os.listdir("/sys/class/net")))
        os.makedirs(state, mode=0o700, exist_ok=True)

    # ------------------------------------------------------------ estado
    def _p(self, name):
        return os.path.join(self.dir, name)

    def _load(self, name, default=None):
        try:
            with open(self._p(name)) as f:
                return json.load(f)
        except (OSError, json.JSONDecodeError):
            return default

    def _save(self, name, data):
        tmp = self._p(name + ".tmp")
        with open(tmp, "w") as f:
            json.dump(data, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, self._p(name))

    def _drop(self, name):
        try:
            os.remove(self._p(name))
        except OSError:
            pass

    def _log(self, **e):
        with open(self._p("log.jsonl"), "a") as f:
            f.write(json.dumps({"ts": self.now(), **e}, ensure_ascii=False) + "\n")

    @contextmanager
    def lock(self):
        fd = os.open(self._p(".lock"), os.O_CREAT | os.O_RDWR, 0o600)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX)
            yield
        finally:
            fcntl.flock(fd, fcntl.LOCK_UN)
            os.close(fd)

    def active(self) -> dict:
        return self._load("active.json", {"rules": [], "tx": None, "by": None, "at": None})

    # ------------------------------------------------------------ nft
    def _nft_json(self) -> dict:
        r = self.run([NFT, "-j", "list", "ruleset"], None)
        if r.returncode != 0:
            raise RuntimeError("nft list falhou: " + (r.stderr or "")[:200])
        return json.loads(r.stdout)

    def _build(self, rules: List[dict]):
        norm = managed.normalize_all(rules, self.ifaces())
        comp = managed.compile_rules(norm)
        hooks = managed.find_hooks(self._nft_json())
        text = managed.script(comp, hooks)
        ok, missing = self.kmod(text)
        if not ok:
            raise managed.Invalid("exigiria carregar módulo(s) do kernel não carregados: " + ", ".join(missing) + " (INC-001: recusado)")
        return norm, comp, hooks, text

    def _apply_text(self, text: str):
        chk = self.run([NFT, "-c", "-f", "-"], text)
        if chk.returncode != 0:
            raise managed.Invalid("o nftables recusou a configuração: " + (chk.stderr or "")[:300])
        r = self.run([NFT, "-f", "-"], text)
        if r.returncode != 0:
            raise RuntimeError("nft -f falhou (nada foi aplicado — transação atômica): " + (r.stderr or "")[:300])

    def _verify(self, comp: Dict[str, List[str]], hooks) -> List[str]:
        j = self._nft_json().get("nftables", [])
        probs = []
        for key, (fam, table, _base, chain) in (("input", managed.INPUT), ("forward", managed.FORWARD)):
            if hooks.get(key) is None:
                continue
            n = sum(1 for i in j if "rule" in i and i["rule"].get("table") == table and i["rule"].get("chain") == chain
                    and i["rule"].get("family") == fam)
            if n != len(comp[key]):
                probs.append(f"{table}/{chain}: esperado {len(comp[key])} regra(s), encontrado {n}")
        h2 = managed.find_hooks({"nftables": j})
        for key in ("input", "forward"):
            if hooks.get(key) is not None and not (h2.get(key) or {}).get("present"):
                probs.append(f"desvio fwc:hook ausente em {key}")
        for ch, key in (("prerouting", "nat"), ("postrouting", "postrouting")):
            n = sum(1 for i in j if "rule" in i and i["rule"].get("table") == "fwcontrol" and i["rule"].get("chain") == ch)
            if n != len(comp.get(key, [])):
                probs.append(f"fwcontrol/{ch}: esperado {len(comp.get(key, []))}, encontrado {n}")
        return probs

    def _arm(self, tx: str) -> None:
        r = self.run(["systemd-run", f"--unit=fwc-rollback-{tx}", f"--on-active={CONFIRM_S}", "--timer-property=AccuracySec=1s",
                      "--setenv=PYTHONPATH=/usr/lib/fw-control", "--description=fw-control: desfazer automatico se nao confirmado",
                      "-p", "CapabilityBoundingSet=CAP_NET_ADMIN", "-p", "NoNewPrivileges=yes", "-p", "ProtectSystem=strict",
                      "-p", "ReadWritePaths=/var/lib/fw-control-apply", "-p", f"ReadWritePaths=-{self.dns_dir}",
                      "-p", "ProtectKernelModules=yes",
                      "/usr/bin/python3", "-m", "fwcontrol.apply_helper", "rollback", tx], None)
        if r.returncode != 0:
            raise RuntimeError("não foi possível armar o desfazer automático (nada foi aplicado): " + (r.stderr or "")[:200])

    def _disarm(self, tx: str) -> None:
        self.run(["systemctl", "stop", f"fwc-rollback-{tx}.timer"], None)

    # ------------------------------------------------------------ rotas/links (domínio "routes")
    def _ipj(self, *args):
        r = self.run(["ip", "-j", "-4", *args], None)
        if r.returncode != 0:
            raise RuntimeError("ip falhou: " + (r.stderr or "")[:200])
        return json.loads(r.stdout or "[]")

    def _routes_have(self) -> dict:
        # SEM filtro "proto 250": com o filtro o `ip -j` omite o campo protocol (bug real de 2026-12-02); filtramos aqui
        return routing.current(self._ipj("route", "show", "table", "all"), self._ipj("rule", "show"))

    def _connected(self) -> Dict[str, List[str]]:
        out: Dict[str, List[str]] = {}
        for i in self._ipj("addr", "show"):
            for a in i.get("addr_info", []):
                if a.get("family") == "inet" and a.get("local") and a.get("prefixlen") is not None:
                    out.setdefault(i["ifname"], []).append(str(ipaddress.ip_interface(f"{a['local']}/{a['prefixlen']}").network))
        return out

    def routes_active(self) -> dict:
        return self._load("routes_active.json", {"doc": routing.EMPTY, "tx": None, "by": None, "at": None})

    def failover_state(self) -> dict:
        return self._load("routes_failover.json", {"on_backup": False, "since": None, "by": None})

    def _routes_build(self, doc, on_backup: Optional[bool] = None):
        norm = routing.normalize(doc, self.ifaces(), self._connected())
        if on_backup is None:
            on_backup = self.failover_state()["on_backup"]
        want = routing.desired(norm, bool(on_backup) and norm["failover"]["enabled"])
        cmds = routing.commands(want, self._routes_have())
        text = "\n".join(" ".join(c) for c in cmds) or "# nada a mudar no kernel"
        return norm, want, cmds, text

    def _routes_exec(self, cmds: List[List[str]]):
        for c in cmds:
            r = self.run(c, None)
            if r.returncode != 0 and not (c[3] == "del" and "No such" in (r.stderr or "")):
                raise RuntimeError(f"'{' '.join(c)}' falhou: " + (r.stderr or "")[:200])

    # ------------------------------------------------------------ exceções de DNS por origem (domínio "dns")
    def dns_active(self) -> dict:
        return self._load("dns_active.json", {"doc": dnsexc.EMPTY, "tx": None, "by": None, "at": None})

    def _dns_path(self) -> str:
        return os.path.join(self.dns_dir, dnsexc.CONF_NAME)

    def _dns_read(self) -> Optional[str]:
        try:
            with open(self._dns_path(), encoding="utf-8") as f:
                return f.read()
        except OSError:
            return None

    def _dns_base(self, with_global: bool) -> dict:
        return dnsexc.read_config(self.dns_dir, self.dns_main, with_global)

    def _dns_put(self, text: Optional[str]) -> None:
        path = self._dns_path()
        if text is None:
            try:
                os.remove(path)
            except FileNotFoundError:
                pass
            return
        tmp = path + ".fwc-new"                      # sem sufixo .conf: o include-toplevel *.conf não enxerga
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(tmp, 0o644)                         # o unbound (usuário unbound) relê no reload
        os.replace(tmp, path)

    def _dns_zones(self, view: str) -> str:
        r = self.run(["unbound-control", "view_list_local_zones", view], None)
        return r.stdout if r.returncode == 0 else ""

    def _dns_write(self, text: Optional[str], norm: Optional[dict] = None) -> List[str]:
        """Troca o arquivo, valida com unbound-checkconf e recarrega SEM perder o cache. Falhou → volta o anterior."""
        old = self._dns_read()
        self._dns_put(text)
        chk = self.run(["unbound-checkconf"], None)
        if chk.returncode != 0:
            self._dns_put(old)
            raise dnsexc.Invalid("o unbound recusou a configuração (nada foi aplicado): " + ((chk.stderr or "") + (chk.stdout or ""))[:300])
        r = self.run(["unbound-control", "reload_keep_cache"], None)
        if r.returncode != 0 or "error" in (r.stdout or "").lower():
            self._dns_put(old)
            self.run(["unbound-control", "reload_keep_cache"], None)
            raise RuntimeError("unbound-control reload falhou (arquivo anterior restaurado): " + ((r.stderr or "") + (r.stdout or ""))[:300])
        st = self.run(["unbound-control", "status"], None)
        probs = [] if st.returncode == 0 else ["unbound não respondeu ao status após recarregar"]
        return probs + (dnsexc.check_loaded(norm, self._dns_zones) if norm else [])

    def dns_status(self) -> dict:
        a = self.dns_active()
        p = self._load("pending.json")
        cur = self._dns_read()
        try:
            base = self._dns_base(False)
            expected = dnsexc.render(p["doc"] if p and p.get("domain") == "dns" else a["doc"], base)
            views, err = dnsexc.views_summary(base), None
        except Exception as e:     # noqa: BLE001
            expected, views, err = None, [], str(e)[:200]
        drift = None
        if cur is not None and expected is not None and cur != expected:
            drift = ("o arquivo existe mas ainda não é gerenciado pelo painel" if not self._load("dns_active.json")
                     else "o arquivo foi alterado fora do painel")
        return {"ok": True, "active": a, "views": views, "file": self._dns_path(), "file_exists": cur is not None,
                "drift": drift, "error": err, "confirm_s": CONFIRM_S}

    def dns_recent(self, req) -> dict:
        src = req.get("src")
        if not isinstance(src, str) or not IP_RE.match(src):
            raise dnsexc.Invalid("IP inválido")
        try:
            with open(self.dns_log, "rb") as f:
                f.seek(0, os.SEEK_END)
                f.seek(max(0, f.tell() - 8 * 1024 * 1024))
                data = f.read().decode("utf-8", "replace").splitlines()[1:]
        except OSError as e:
            raise RuntimeError("não consegui ler o log do DNS: " + str(e)[:100])
        return {"ok": True, **dnsexc.recent(data, src)}

    # ------------------------------------------------------------ genérico por domínio
    def _domain_cur(self, domain: str):
        if domain == "dns":
            return self.dns_active()["doc"]
        return self.active()["rules"] if domain == "rules" else self.routes_active()["doc"]

    def _domain_build(self, domain: str, doc):
        if domain == "rules":
            norm, comp, hooks, text = self._build(doc)
            return norm, (comp, hooks), text, managed.lockout_warnings(norm)
        if domain == "dns":
            base = self._dns_base(True)
            norm, warns = dnsexc.normalize(doc, base)
            text = dnsexc.render(norm, base)
            return norm, (text, norm), text, warns
        norm, want, cmds, text = self._routes_build(doc)
        warns = []
        if norm["failover"]["enabled"]:
            warns.append("Failover ligado: se o link principal cair por 30 s e o reserva estiver respondendo, a navegação passa "
                         "pelo reserva até o principal voltar. Durante o failover, a VPN que entra pelo link principal fica "
                         "indisponível (ela entra pelo caminho da VPS normalmente).")
        return norm, (want, cmds), text, warns

    def _domain_exec(self, domain: str, payload, text: str):
        if domain == "rules":
            self._apply_text(text)
            return self._verify(*payload)
        if domain == "dns":
            return self._dns_write(*payload)
        want, cmds = payload
        self._routes_exec(cmds)
        return routing.matches(want, self._routes_have())

    def _domain_diff(self, domain, old, new):
        if domain == "dns":
            return dnsexc.diff(old, new)
        return managed.diff(old, new) if domain == "rules" else routing.diff(old, new)

    # ------------------------------------------------------------ ops
    def status(self) -> dict:
        a = self.active()
        p = self._load("pending.json")
        try:
            hooks = managed.find_hooks(self._nft_json())
        except Exception as e:     # noqa: BLE001
            hooks = {"error": str(e)[:200]}
        if p:
            p = {"domain": p.get("domain", "rules"), "rules": p.get("rules", []), "doc": p.get("doc"),
                 **{k: p[k] for k in ("tx", "by", "at", "deadline", "reason", "changes")}}
            p["remaining_s"] = max(0, int(p["deadline"] - self.now()))
        return {"ok": True, "active": a, "pending": p, "hooks": hooks, "confirm_s": CONFIRM_S}

    def routes_status(self) -> dict:
        a = self.routes_active()
        try:
            have = self._routes_have()
            p = self._load("pending.json")
            doc = p["doc"] if p and p.get("domain") == "routes" else a["doc"]
            norm = routing.normalize(doc, None, None)
            want = routing.desired(norm, self.failover_state()["on_backup"] and norm["failover"]["enabled"])
            probs = routing.matches(want, have)
        except Exception as e:     # noqa: BLE001
            have, probs = None, [str(e)[:200]]
        return {"ok": True, "active": a, "failover": self.failover_state(), "kernel": have, "problems": probs,
                "connected": self._connected(), "confirm_s": CONFIRM_S}

    def plan(self, req) -> dict:
        d = _domain(req)
        doc = req.get("rules") if d == "rules" else req.get("doc")
        norm, _payload, text, warns = self._domain_build(d, doc)
        return {"ok": True, "domain": d, "rules": norm if d == "rules" else None, "doc": norm if d != "rules" else None,
                "script": text, "changes": self._domain_diff(d, self._domain_cur(d), norm), "warnings": warns}

    def apply(self, req) -> dict:
        author = _author(req)
        d = _domain(req)
        with self.lock():
            if self._load("pending.json"):
                raise managed.Invalid("já existe uma alteração aguardando confirmação — confirme ou desfaça antes")
            prev = self._domain_cur(d)
            norm, payload, text, _w = self._domain_build(d, req.get("rules") if d == "rules" else req.get("doc"))
            changes = self._domain_diff(d, prev, norm)
            if not changes:
                raise managed.Invalid("nenhuma mudança em relação ao que está aplicado")
            tx = uuid.uuid4().hex[:12]
            pend = {"domain": d, "tx": tx, "by": author, "at": self.now(), "deadline": self.now() + CONFIRM_S,
                    "rules": norm if d == "rules" else [], "doc": norm if d != "rules" else None,
                    "prev_doc": prev, "reason": str(req.get("reason") or "")[:200], "changes": changes, "script": text}
            if d == "dns":
                pend["prev_text"] = self._dns_read()
            self._save("pending.json", pend)
            try:
                self._arm(tx)                          # sem desfazer automático, não aplica
            except Exception:
                self._drop("pending.json")
                raise
            try:
                probs = self._domain_exec(d, payload, text)
            except Exception as e:
                self._log(op="apply", domain=d, tx=tx, by=author, result="FAILED", error=str(e)[:300])
                try:
                    self._rollback_locked(tx, "apply-failed")      # rotas não são atômicas: volta ao anterior
                finally:
                    self._disarm(tx)
                    self._drop("pending.json")
                raise
            if probs:
                self._log(op="apply", domain=d, tx=tx, by=author, result="VERIFY_FAILED", problems=probs)
                self._rollback_locked(tx, "verify")
                raise RuntimeError("verificação pós-aplicação falhou, alteração desfeita: " + "; ".join(probs))
            self._log(op="apply", domain=d, tx=tx, by=author, result="PENDING", changes=len(changes), reason=pend["reason"])
            return {"ok": True, "tx": tx, "deadline": pend["deadline"], "confirm_s": CONFIRM_S, "changes": changes}

    def confirm(self, req) -> dict:
        author = _author(req)
        tx = _tx(req)
        with self.lock():
            p = self._load("pending.json")
            if not p or p["tx"] != tx:
                raise managed.Invalid("não há alteração pendente com esse id (pode já ter sido desfeita pelo tempo)")
            if self.now() > p["deadline"]:
                raise managed.Invalid("prazo de confirmação expirado — a alteração está sendo desfeita")
            self._disarm(tx)
            meta = {"tx": tx, "by": p["by"], "at": p["at"], "confirmed_by": author, "confirmed_at": self.now(), "script": p["script"]}
            if p.get("domain", "rules") == "rules":
                self._save("active.json", {"rules": p["rules"], **meta})
            elif p["domain"] == "dns":
                self._save("dns_active.json", {"doc": p["doc"], **meta})
            else:
                self._save("routes_active.json", {"doc": p["doc"], **meta})
                if not p["doc"]["failover"]["enabled"]:
                    self._save("routes_failover.json", {"on_backup": False, "since": self.now(), "by": author})
            self._drop("pending.json")
            self._log(op="confirm", domain=p.get("domain", "rules"), tx=tx, by=author, result="COMMITTED")
            return {"ok": True, "tx": tx, "committed": True}

    def _rollback_locked(self, tx: str, by: str) -> dict:
        p = self._load("pending.json")
        if not p or p["tx"] != tx:
            return {"ok": True, "tx": tx, "noop": True}
        d = p.get("domain", "rules")
        prev = p["prev_doc"] if "prev_doc" in p else (p.get("prev") or {}).get("rules", [])
        if d == "dns":                     # volta o ARQUIVO anterior byte a byte (não depende de revalidar o documento)
            self._dns_write(p.get("prev_text"))
        else:
            _n, payload, text, _w = self._domain_build(d, prev)
            self._domain_exec(d, payload, text)
        self._drop("pending.json")
        self._disarm(tx)
        self._log(op="rollback", domain=d, tx=tx, by=by, result="RESTORED")
        return {"ok": True, "tx": tx, "restored": True}

    def rollback(self, req) -> dict:
        author = _author(req) if req.get("author") != "watchdog" else "watchdog"
        tx = _tx(req)
        with self.lock():
            return self._rollback_locked(tx, author)

    def failover(self, req) -> dict:
        """Chamado pelo monitor de links (ou manualmente): 'backup' = navegação pelo reserva; 'primary' = volta ao normal.
        Só existe se o failover estiver CONFIRMADO no documento de rotas. Nunca apaga a rota do DHCP."""
        author = _author(req)
        state = req.get("state")
        if state not in ("backup", "primary"):
            raise managed.Invalid("estado deve ser backup|primary")
        with self.lock():
            doc = self.routes_active()["doc"]
            if not doc["failover"]["enabled"]:
                raise managed.Invalid("failover não está ligado")
            p = self._load("pending.json")
            if p and p.get("domain") == "routes":
                raise managed.Invalid("há alteração de rotas pendente de confirmação")
            on = state == "backup"
            if self.failover_state()["on_backup"] == on:
                return {"ok": True, "noop": True, "on_backup": on}
            _n, want, cmds, _t = self._routes_build(doc, on)
            self._routes_exec(cmds)
            self._save("routes_failover.json", {"on_backup": on, "since": self.now(), "by": author})
            self._log(op="failover", domain="routes", by=author, result="BACKUP" if on else "PRIMARY", commands=len(cmds))
            return {"ok": True, "on_backup": on}

    def reapply(self) -> dict:
        """Após o inframais-rede recriar as tabelas / networkd mexer nas rotas: reaplica o vigente dos dois domínios."""
        with self.lock():
            p = self._load("pending.json")
            if p and self.now() > p["deadline"]:       # ex.: reboot com alteração pendente (o temporizador transitório some)
                self._log(op="reapply", note="pendente expirada sem confirmação → desfeita", tx=p["tx"])
                self._rollback_locked(p["tx"], "reapply-expired")
                p = None
            rd = p.get("domain", "rules") if p else None
            rules = p["rules"] if rd == "rules" else self.active()["rules"]
            _n, comp, hooks, text = self._build(rules)
            self._apply_text(text)
            doc = p["doc"] if rd == "routes" else self.routes_active()["doc"]
            _n2, _want, cmds, _t = self._routes_build(doc)
            self._routes_exec(cmds)
            self._log(op="reapply", result="OK", rules=len(rules), route_cmds=len(cmds), pending=bool(p))
            return {"ok": True, "rules": len(rules), "route_cmds": len(cmds)}

    def guard(self) -> dict:
        """A cada minuto (timer): se os scripts recriaram as tabelas ou o networkd removeu rotas do painel, reaplica.
        Não faz nada quando o estado real já confere ou quando o painel não tem nada."""
        p = self._load("pending.json")
        if p and self.now() > p["deadline"] + 30:          # temporizador perdido (reboot/erro): desfaz
            return self.reapply()
        rd = p.get("domain", "rules") if p else None
        rules = p["rules"] if rd == "rules" else self.active()["rules"]
        doc = p["doc"] if rd == "routes" else self.routes_active()["doc"]
        need = False
        if rules:
            comp = managed.compile_rules(managed.normalize_all(rules, self.ifaces()))
            need = bool(self._verify(comp, managed.find_hooks(self._nft_json())))
        if not need:
            _n, _w, cmds, _t = self._routes_build(doc)
            need = bool(cmds)
        if not need:
            return {"ok": True, "noop": "estado confere" if rules or doc["links"] or doc["static_routes"] else "painel vazio"}
        return self.reapply()

    def history(self, limit=50) -> dict:
        try:
            with open(self._p("log.jsonl")) as f:
                lines = f.readlines()[-limit:]
        except OSError:
            lines = []
        return {"ok": True, "events": [json.loads(l) for l in reversed(lines) if l.strip()]}


def _author(req) -> str:
    a = req.get("author")
    if not isinstance(a, str) or not AUTHOR_RE.match(a):
        raise managed.Invalid("autor inválido")
    return a


def _domain(req) -> str:
    d = req.get("domain") or "rules"
    if d not in ("rules", "routes", "dns"):
        raise managed.Invalid("domínio inválido")
    return d


def _tx(req) -> str:
    t = req.get("tx")
    if not isinstance(t, str) or not TX_RE.match(t):
        raise managed.Invalid("tx inválido")
    return t


ALLOWED_KEYS = {"op", "rules", "doc", "domain", "state", "author", "reason", "tx", "src"}


def dispatch(h: Helper, req: dict) -> dict:
    ops = {"status": lambda r: h.status(), "routes_status": lambda r: h.routes_status(), "plan": h.plan, "apply": h.apply,
           "confirm": h.confirm, "rollback": h.rollback, "failover": h.failover, "history": lambda r: h.history(),
           "dns_status": lambda r: h.dns_status(), "dns_recent": h.dns_recent}
    if not isinstance(req, dict) or not set(req) <= ALLOWED_KEYS or req.get("op") not in ops:
        return {"ok": False, "error": "bad request"}
    try:
        return ops[req["op"]](req)
    except (managed.Invalid, routing.Invalid, dnsexc.Invalid) as e:
        return {"ok": False, "error": str(e)[:400], "kind": "VALIDATION"}
    except Exception as e:      # noqa: BLE001
        return {"ok": False, "error": str(e)[:400], "kind": "APPLY_ERROR"}


def handle(h: Helper, conn: socket.socket, uids):
    pid, uid, gid = struct.unpack("3i", conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize("3i")))
    if uid not in uids:
        conn.sendall(b'{"ok":false,"error":"peer not allowed"}\n')
        return
    conn.settimeout(5)
    buf = b""
    while b"\n" not in buf and len(buf) < 512 * 1024:
        chunk = conn.recv(65536)
        if not chunk:
            break
        buf += chunk
    try:
        res = dispatch(h, json.loads(buf.split(b"\n")[0] or b"{}"))
    except (json.JSONDecodeError, UnicodeDecodeError):
        res = {"ok": False, "error": "bad request"}
    conn.settimeout(60)
    conn.sendall((json.dumps(res, ensure_ascii=False) + "\n").encode())


def client(req: dict, path: Optional[str] = None, timeout=60) -> dict:
    path = path or os.environ.get("FWC_APPLY_SOCKET", "/run/fw-control/apply.sock")
    s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    s.settimeout(timeout)
    s.connect(path)
    s.sendall((json.dumps(req) + "\n").encode())
    data = b""
    while not data.endswith(b"\n"):
        c = s.recv(1 << 20)
        if not c:
            break
        data += c
    s.close()
    return json.loads(data)


def main():
    if len(sys.argv) >= 2 and sys.argv[1] in ("rollback", "reapply", "guard"):
        if os.geteuid() != 0:
            sys.exit("somente root")
        h = Helper()
        try:
            res = (h.reapply() if sys.argv[1] == "reapply" else h.guard() if sys.argv[1] == "guard"
                   else dispatch(h, {"op": "rollback", "tx": sys.argv[2], "author": "watchdog"}))
        except Exception as e:      # noqa: BLE001
            res = {"ok": False, "error": str(e)[:400]}
        print(json.dumps(res, ensure_ascii=False))
        sys.exit(0 if res.get("ok") else 1)
    from .snapshot_helper import allowed_uids
    uids = allowed_uids()
    h = Helper()
    sock = socket.socket(fileno=3) if os.environ.get("LISTEN_FDS") == "1" else None
    if sock is None:
        sys.exit("use via systemd socket activation")
    while True:
        conn, _ = sock.accept()
        with conn:
            try:
                handle(h, conn, uids)
            except (OSError, ValueError):
                pass


if __name__ == "__main__":
    main()
