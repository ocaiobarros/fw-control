"""Descoberta REAL de quem escreve no netfilter, por processo.

Fonte primária: registros NETFILTER_CFG do kernel no log do auditd (o kernel emite um por alteração de tabela/chain/regra,
com pid/comm), unidos ao registro SYSCALL do mesmo evento (exe, ppid, auid = usuário de login, uid).
Fonte complementar: sockets NETLINK_NETFILTER abertos agora (/proc/net/netlink, protocolo 12) → processo e unit systemd.

Só metadados do processo saem daqui: nunca argv/proctitle (podem conter dados de terceiros). Leitura limitada.
"""
from __future__ import annotations

import os
import re
from typing import Dict, Iterable, List, Optional

AUDIT_FILES = ("/var/log/audit/audit.log.1", "/var/log/audit/audit.log")   # antigo → recente
MAX_BYTES_PER_FILE = 16 << 20
MAX_EVENTS = 2000
NETLINK_NETFILTER = 12
_ID = re.compile(r"msg=audit\((\d+)\.(\d+):(\d+)\)")
_KV = re.compile(r'(\w+)=("[^"]*"|\S+)')
UNSET_AUID = "4294967295"


def _kv(line: str) -> Dict[str, str]:
    return {k: v.strip('"') for k, v in _KV.findall(line)}


def _user(uid: Optional[str]) -> Optional[str]:
    if uid is None or uid == UNSET_AUID:
        return None
    try:
        import pwd
        return pwd.getpwuid(int(uid)).pw_name
    except (KeyError, ValueError):
        return uid


def _attach(ev: dict, kv: Dict[str, str]) -> None:
    ev.update({"exe": kv.get("exe"), "ppid": kv.get("ppid"), "uid": _user(kv.get("uid")), "auid": _user(kv.get("auid")),
               "launched_by": "service" if kv.get("auid") == UNSET_AUID else "login-session"})


NS_TOOLS = ("/unshare", "/nsenter", "/ip")     # ip só conta como 'netns' se for o próprio lançador (ip netns exec)


def _netns(ev: dict, execs: Dict[str, List[str]], parents: Dict[str, str]) -> str:
    """O registro NETFILTER_CFG não traz o namespace de rede. Se o próprio processo ou um ancestral auditado (até 4 níveis)
    passou por unshare/nsenter/ip-netns, a alteração foi num namespace ISOLADO (ex.: testes), não no firewall de produção."""
    pid, depth, seen = ev.get("pid"), 0, False
    while pid and depth < 5:
        chain = execs.get(pid)
        if chain:
            seen = True
            if any(x.endswith(NS_TOOLS) for x in chain):
                return "isolated"
        pid = parents.get(pid) or (ev.get("ppid") if depth == 0 else None)
        depth += 1
    return "host-presumed" if not seen else "host"


def parse_audit(lines: Iterable[str]) -> List[dict]:
    """NETFILTER_CFG + SYSCALL (mesmo id) → evento. Execve auditados dão o executável do processo-pai quando existirem."""
    events: List[dict] = []
    pending: Dict[str, dict] = {}
    recent_sys: Dict[str, dict] = {}   # SYSCALL que chegou ANTES do NETFILTER_CFG do mesmo evento
    execs: Dict[str, List[str]] = {}  # pid → exes em ordem (execve auditados): resolve o pai e detecta namespace isolado
    parents: Dict[str, str] = {}      # pid → ppid (dos mesmos execve)
    for line in lines:
        if line.startswith("type=NETFILTER_CFG "):
            m = _ID.search(line)
            if not m:
                continue
            kv = _kv(line)
            ev = {"ts": int(m.group(1)), "serial": int(m.group(3)), "table": (kv.get("table") or "?").split(":")[0],
                  "generation": (kv.get("table") or "").partition(":")[2] or None, "family": kv.get("family"), "op": kv.get("op"),
                  "entries": int(kv["entries"]) if kv.get("entries", "").isdigit() else None, "pid": kv.get("pid"), "comm": kv.get("comm")}
            events.append(ev)
            sk = recent_sys.pop(m.group(3), None)
            if sk is not None:
                _attach(ev, sk)
            else:
                pending[m.group(3)] = ev
        elif line.startswith("type=SYSCALL "):
            m = _ID.search(line)
            if not m:
                continue
            kv = _kv(line)
            if kv.get("syscall") == "59" and kv.get("success") == "yes":
                execs.setdefault(kv.get("pid", ""), []).append(kv.get("exe", ""))
                parents[kv.get("pid", "")] = kv.get("ppid", "")
            ev = pending.pop(m.group(3), None)
            if ev is not None:
                _attach(ev, kv)
            else:
                recent_sys[m.group(3)] = kv
                if len(recent_sys) > 64:
                    recent_sys.pop(next(iter(recent_sys)))
    for ev in events:
        ev.setdefault("launched_by", "UNKNOWN")      # SYSCALL correspondente fora da janela lida
        if ev.get("ppid") in execs:
            ev["parent_exe"] = execs[ev["ppid"]][-1]
        ev["netns"] = _netns(ev, execs, parents)
    return events[-MAX_EVENTS:]


def read_audit_tail(files=AUDIT_FILES, max_bytes=MAX_BYTES_PER_FILE) -> List[str]:
    out: List[str] = []
    for p in files:
        try:
            with open(p, "rb") as f:
                f.seek(0, 2)
                size = f.tell()
                f.seek(max(0, size - max_bytes))
                data = f.read()
        except OSError:
            continue
        lines = data.decode("utf-8", errors="replace").splitlines()
        if size > max_bytes:
            lines = lines[1:]          # primeira linha pode estar cortada
        out.extend(l for l in lines if l.startswith(("type=NETFILTER_CFG ", "type=SYSCALL ")))
    return out


def _proc(pid: str, proc="/proc") -> dict:
    d = {"pid": pid}
    try:
        with open(f"{proc}/{pid}/comm") as f:
            d["comm"] = f.read().strip()
        with open(f"{proc}/{pid}/cgroup") as f:
            cg = f.read().strip().rsplit("/", 1)[-1]
        d["unit"] = cg if cg.endswith((".service", ".scope")) else None
        d["alive"] = True
    except OSError:
        d["alive"] = False
    return d


def netlink_holders(proc="/proc") -> List[dict]:
    """Processos com socket NETLINK_NETFILTER aberto agora (portid = pid quando atribuído pelo kernel; senão varre fds)."""
    inodes: Dict[str, str] = {}
    try:
        with open(f"{proc}/net/netlink") as f:
            next(f, None)
            for l in f:
                c = l.split()
                if len(c) >= 10 and c[1] == str(NETLINK_NETFILTER) and c[2] != "0":
                    inodes[c[9]] = c[2]
    except OSError:
        return []
    found: Dict[str, dict] = {}
    unresolved = set(inodes)
    for ino, portid in inodes.items():
        if portid.isdigit() and os.path.exists(f"{proc}/{portid}/fd"):
            try:
                if any(os.readlink(f"{proc}/{portid}/fd/{fd}") == f"socket:[{ino}]" for fd in os.listdir(f"{proc}/{portid}/fd")):
                    found.setdefault(portid, {**_proc(portid, proc), "sockets": 0, "basis": "fd"})["sockets"] += 1
                    unresolved.discard(ino)
            except OSError:
                # sem permissão para os fds (processo de outro uid; o helper não tem CAP_SYS_PTRACE): portid atribuído
                # pelo kernel = pid do processo que abriu o socket → evidência mais fraca, rotulada
                found.setdefault(portid, {**_proc(portid, proc), "sockets": 0, "basis": "portid"})["sockets"] += 1
                unresolved.discard(ino)
    if unresolved:
        for pid in (p for p in os.listdir(proc) if p.isdigit()):
            try:
                for fd in os.listdir(f"{proc}/{pid}/fd"):
                    t = os.readlink(f"{proc}/{pid}/fd/{fd}")
                    if t.startswith("socket:[") and t[8:-1] in unresolved:
                        found.setdefault(pid, {**_proc(pid, proc), "sockets": 0, "basis": "fd"})["sockets"] += 1
                        unresolved.discard(t[8:-1])
            except OSError:
                continue
            if not unresolved:
                break
    return sorted(found.values(), key=lambda x: x.get("comm") or "")


def writer_key(ev: dict) -> str:
    who = ev.get("parent_exe") or ev.get("exe") or ev.get("comm") or "?"
    return f"{who}|{ev.get('launched_by')}|{ev.get('auid') or ''}"


def summarize(events: List[dict], holders: List[dict], tables: Optional[List[str]] = None) -> dict:
    """Por tabela: quais processos a alteraram (janela do audit) + quem tem socket netfilter aberto agora."""
    by_table: Dict[str, Dict[str, dict]] = {}
    w0, w1 = (events[0]["ts"], events[-1]["ts"]) if events else (None, None)
    isolated = [e for e in events if e.get("netns") == "isolated"]
    events = [e for e in events if e.get("netns") != "isolated"]
    for ev in events:
        w = by_table.setdefault(ev["table"], {}).setdefault(writer_key(ev), {
            "exe": ev.get("exe"), "comm": ev.get("comm"), "parent_exe": ev.get("parent_exe"), "launched_by": ev.get("launched_by"),
            "login_user": ev.get("auid"), "uid": ev.get("uid"), "changes": 0, "ops": {}, "first_ts": ev["ts"], "last_ts": ev["ts"]})
        w["changes"] += 1
        w["ops"][ev.get("op") or "?"] = w["ops"].get(ev.get("op") or "?", 0) + 1
        w["first_ts"], w["last_ts"] = min(w["first_ts"], ev["ts"]), max(w["last_ts"], ev["ts"])
    names = sorted(set(by_table) | set(tables or []))
    rows = [{"table": t, "writers": sorted(by_table.get(t, {}).values(), key=lambda w: -w["last_ts"]),
             "observed_change": t in by_table} for t in names]
    return {"tables": rows, "events": len(events), "isolated_netns_events": len(isolated),
            "isolated_netns_last_ts": isolated[-1]["ts"] if isolated else None, "window_start_ts": w0, "window_end_ts": w1, "netlink_holders": holders}
