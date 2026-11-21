"""Candidate configuration routes. Nothing here can reach the production dataplane:
apply(target=production) -> 403 ADOPTION_NOT_AUTHORIZED; apply(target=lab:*) -> needs the LAB broker (absent here)."""
from __future__ import annotations

import copy
import json
import uuid
from typing import Any, Dict, List, Optional

from fastapi import Depends, Header, Request
from pydantic import BaseModel, Field, ValidationError

from .. import gate, timeutil
from ..analyzer import validate
from ..changes import dependents, human_diff, lockout_analysis, risk, technical_diff
from ..compiler import render
from ..kmod_guard import check_links
from ..model import COLLECTIONS, ConfigDocument
from ..samples import lab_document
from ..sdwan import explain_steering, generate_plan, rank, validate_network
from ..simulator import Packet, simulate
from .core import Ctx, Problem

EDITABLE = ("CANDIDATE",)
WRITE_PERM = {"zones": "network.write", "address_objects": "objects.write", "address_groups": "objects.write",
              "services": "objects.write", "service_groups": "objects.write", "policies": "policy.write", "nat": "nat.write",
              "routes": "routing.write", "wan_links": "network.write", "link_groups": "network.write", "vlans": "network.write",
              "trunks": "network.write", "lan_networks": "network.write", "bonds": "network.write", "probe_sets": "network.write",
              "quality_profiles": "network.write", "sdwan_policies": "network.write"}


class NewConfig(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    comment: str = Field("", max_length=1000)
    source: str = Field("empty", alias="from", max_length=64)


class DocIn(BaseModel):
    document: Dict[str, Any]


class ReorderIn(BaseModel):
    ids: List[str]


class ApplyIn(BaseModel):
    target: str = Field(..., max_length=64)
    reason: str = Field(..., min_length=5, max_length=1000)
    confirm_timeout_s: int = Field(120, ge=30, le=600)


class DecisionIn(BaseModel):
    comment: str = Field("", max_length=2000)


class CommentIn(BaseModel):
    body: str = Field(..., min_length=1, max_length=4000)


class SteerIn(BaseModel):
    src: str
    dst: str
    proto: str = Field("TCP", regex=r"^(TCP|UDP|ICMP|ICMPV6)\Z")
    dport: int = Field(0, ge=0, le=65535)
    profile: Optional[str] = Field(None, max_length=40)
    in_zone: Optional[str] = Field(None, max_length=63)


def register(app, st, ready, perm, reauth):
    db, audit = st.db, st.audit

    def row(cid):
        r = db.conn().execute("SELECT * FROM config_versions WHERE id=?", (cid,)).fetchone()
        if not r:
            raise Problem(404, "NOT_FOUND", "Versão inexistente")
        return r

    def view(r, full=False):
        v = {k: r[k] for k in ("id", "state", "parent_id", "name", "comment", "author", "created_at", "updated_at", "revision",
                               "base_observed_sha", "target")}
        val = json.loads(r["validation"]) if r["validation"] else None
        v["validation_ok"] = val["ok"] if val else None
        drift = (st.observed.data("drift") or {}).get("current_sha256")
        v["observed_changed_since_creation"] = bool(r["base_observed_sha"] and drift and drift != r["base_observed_sha"])
        if full:
            v["document"] = json.loads(r["document"])
            v["validation"] = val
        return v

    def load(r) -> ConfigDocument:
        return ConfigDocument.parse_raw(r["document"])

    def save(cid, doc: ConfigDocument, ctx: Ctx, action, before=None, if_match: Optional[str] = None):
        r = row(cid)
        if r["state"] not in EDITABLE:
            raise Problem(409, "NOT_EDITABLE", f"Versão em estado {r['state']} não é editável; crie um novo candidato")
        if if_match is not None and str(r["revision"]) != if_match.strip('"'):
            raise Problem(409, "CONFLICT", "O candidato foi alterado por outra sessão", extra={"current_revision": r["revision"]})
        with db.tx() as c:
            n = c.execute("UPDATE config_versions SET document=?, validation=NULL, rendered=NULL, updated_at=?, revision=revision+1 "
                          "WHERE id=? AND revision=?", (doc.json(), timeutil.iso(), cid, r["revision"])).rowcount
            if n != 1:
                raise Problem(409, "CONFLICT", "Edição concorrente detectada")
            audit.write(ctx.username, action, "SUCCESS", target=cid, before=before, source_ip=ctx.ip, session=ctx.session_id, conn=c)
        return view(row(cid))

    # ---------------------------------------------------------------- versions
    @app.get("/api/v1/configs")
    def list_configs(ctx: Ctx = Depends(perm("policy.read"))):
        return {"items": [view(r) for r in db.conn().execute("SELECT * FROM config_versions ORDER BY created_at DESC")]}

    @app.post("/api/v1/configs", status_code=201)
    def new_config(body: NewConfig, ctx: Ctx = Depends(perm("policy.write"))):
        if body.source == "empty":
            doc, parent = ConfigDocument(site_id=st.settings.site_id, node_id=st.settings.node_id), None
        elif body.source == "sample":
            doc, parent = lab_document(), None
        else:
            src = row(body.source)
            doc, parent = load(src), src["id"]
        cid, ts = str(uuid.uuid4()), timeutil.iso()
        drift = (st.observed.data("drift") or {}).get("current_sha256")
        with db.tx() as c:
            c.execute("INSERT INTO config_versions (id,state,parent_id,name,comment,author,document,site_id,node_id,created_at,updated_at,"
                      "revision,base_observed_sha,base_document) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?)",
                      (cid, "CANDIDATE", parent, body.name, body.comment, ctx.username, doc.json(), st.settings.site_id,
                       st.settings.node_id, ts, ts, drift, doc.json()))
            audit.write(ctx.username, "config.create", "SUCCESS", target=cid, after={"from": body.source, "name": body.name},
                        source_ip=ctx.ip, conn=c)
        return view(row(cid), True)

    @app.get("/api/v1/configs/{cid}")
    def get_config(cid: str, ctx: Ctx = Depends(perm("policy.read"))):
        return view(row(cid), True)

    @app.put("/api/v1/configs/{cid}/document")
    def put_doc(cid: str, body: DocIn, ctx: Ctx = Depends(perm("policy.write")), if_match: Optional[str] = Header(None)):
        try:
            doc = ConfigDocument.parse_obj(body.document)
        except ValidationError as e:
            raise Problem(422, "VALIDATION", "Documento inválido", extra={"errors": e.errors()})
        return save(cid, doc, ctx, "config.document.replace", if_match=if_match)

    # ---------------------------------------------------------------- collection items
    def coll_check(coll):
        if coll not in COLLECTIONS:
            raise Problem(404, "NOT_FOUND", "Coleção inexistente")

    @app.get("/api/v1/configs/{cid}/items/{coll}")
    def items(cid: str, coll: str, ctx: Ctx = Depends(perm("policy.read"))):
        coll_check(coll)
        return {"source": "CANDIDATE", "items": [x.dict() for x in getattr(load(row(cid)), coll)]}

    @app.post("/api/v1/configs/{cid}/items/{coll}", status_code=201)
    def add_item(cid: str, coll: str, item: Dict[str, Any], request: Request, ctx: Ctx = Depends(ready),
                 if_match: Optional[str] = Header(None)):
        coll_check(coll)
        if WRITE_PERM[coll] not in ctx.perms:
            raise Problem(403, "FORBIDDEN", "Permissão insuficiente", f"requer {WRITE_PERM[coll]}")
        doc = load(row(cid))
        try:
            obj = COLLECTIONS[coll].parse_obj({**item, **({"created_by": ctx.username, "created_at": timeutil.iso()}
                                                         if coll == "policies" else {})})
            getattr(doc, coll).append(obj)
            doc = ConfigDocument.parse_obj(doc.dict())
        except ValidationError as e:
            raise Problem(422, "VALIDATION", "Item inválido", extra={"errors": e.errors()})
        out = save(cid, doc, ctx, f"config.{coll}.add", if_match=if_match)
        return {**out, "item": obj.dict()}

    @app.put("/api/v1/configs/{cid}/items/{coll}/{iid}")
    def put_item(cid: str, coll: str, iid: str, item: Dict[str, Any], ctx: Ctx = Depends(ready),
                 if_match: Optional[str] = Header(None)):
        coll_check(coll)
        if WRITE_PERM[coll] not in ctx.perms:
            raise Problem(403, "FORBIDDEN", "Permissão insuficiente")
        doc = load(row(cid))
        lst = getattr(doc, coll)
        idx = next((i for i, x in enumerate(lst) if getattr(x, "id", None) == iid), None)
        if idx is None:
            raise Problem(404, "NOT_FOUND", "Item inexistente")
        before = lst[idx].dict()
        try:
            extra = {"modified_by": ctx.username, "updated_at": timeutil.iso()} if coll == "policies" else {}
            lst[idx] = COLLECTIONS[coll].parse_obj({**before, **item, "id": iid, **extra})
            doc = ConfigDocument.parse_obj(doc.dict())
        except ValidationError as e:
            raise Problem(422, "VALIDATION", "Item inválido", extra={"errors": e.errors()})
        return save(cid, doc, ctx, f"config.{coll}.update", before=before, if_match=if_match)

    @app.delete("/api/v1/configs/{cid}/items/{coll}/{iid}")
    def del_item(cid: str, coll: str, iid: str, ctx: Ctx = Depends(ready), if_match: Optional[str] = Header(None)):
        coll_check(coll)
        if WRITE_PERM[coll] not in ctx.perms:
            raise Problem(403, "FORBIDDEN", "Permissão insuficiente")
        doc = load(row(cid))
        deps = dependents(doc, coll, iid)
        if deps:
            raise Problem(409, "DEPENDENCY", "Item em uso; resolva as dependências antes", extra={"dependents": deps})
        lst = getattr(doc, coll)
        idx = next((i for i, x in enumerate(lst) if getattr(x, "id", None) == iid), None)
        if idx is None:
            raise Problem(404, "NOT_FOUND", "Item inexistente")
        before = lst.pop(idx).dict()
        return save(cid, doc, ctx, f"config.{coll}.delete", before=before, if_match=if_match)

    @app.post("/api/v1/configs/{cid}/items/{coll}/reorder")
    def reorder(cid: str, coll: str, body: ReorderIn, ctx: Ctx = Depends(ready), if_match: Optional[str] = Header(None)):
        coll_check(coll)
        if WRITE_PERM[coll] not in ctx.perms:
            raise Problem(403, "FORBIDDEN", "Permissão insuficiente")
        doc = load(row(cid))
        lst = getattr(doc, coll)
        by = {x.id: x for x in lst}
        if sorted(body.ids) != sorted(by):
            raise Problem(422, "VALIDATION", "A lista deve conter exatamente os ids atuais")
        old = [x.name for x in lst]
        setattr(doc, coll, [by[i] for i in body.ids])
        out = save(cid, doc, ctx, f"config.{coll}.reorder", before={"order": old})
        return {**out, "old_order": old, "new_order": [by[i].name for i in body.ids], "applied": False}

    # ---------------------------------------------------------------- analysis
    def _persist_validation(cid, rep, revision):
        rep["revision"] = revision
        # only store if the document did not change while validating (review #12)
        db.conn().execute("UPDATE config_versions SET validation=? WHERE id=? AND revision=?", (json.dumps(rep), cid, revision))

    @app.post("/api/v1/configs/{cid}/validate")
    def do_validate(cid: str, ctx: Ctx = Depends(perm("policy.read"))):
        r0 = row(cid)
        doc = load(r0)
        rep = validate(doc, syntax_check=True).to_dict()
        net = network_validation(doc)
        rep["findings"] += net["findings"]
        for k in rep["counts"]:
            rep["counts"][k] += net["counts"].get(k, 0)
        rep["ok"] = rep["ok"] and net["ok"]
        _persist_validation(cid, rep, r0["revision"])
        audit.write(ctx.username, "config.validate", "PASS" if rep["ok"] else "FAIL", target=cid, source_ip=ctx.ip)
        return rep

    def network_validation(doc):
        o = st.observed
        observed = {"interfaces": [i["name"] for i in o.interfaces()] if o.data("links") else None,
                    "dhcp_server_running": True,   # observed: dhcpd process started by inframais-rede (docs/06-servicos.md)
                    "rp_filter": (o.data("sysctl") or {}).get("net.ipv4.conf.all.rp_filter"),
                    "management_interfaces": ["tailscale0", "enp4s0", "tun0"]}
        return validate_network(doc, observed).to_dict()

    @app.post("/api/v1/configs/{cid}/network/validate")
    def net_validate(cid: str, ctx: Ctx = Depends(perm("network.read"))):
        return network_validation(load(row(cid)))

    @app.post("/api/v1/configs/{cid}/simulate")
    def do_simulate(cid: str, pkt: Packet, ctx: Ctx = Depends(perm("policy.read"))):
        return {"source": "CANDIDATE", "kernel_touched": False, **simulate(load(row(cid)), pkt).to_dict()}

    @app.get("/api/v1/configs/{cid}/render")
    def do_render(cid: str, ctx: Ctx = Depends(perm("policy.read"))):
        try:
            c = render(load(row(cid)))
        except (KeyError, ValueError) as e:
            raise Problem(422, "RENDER_ERROR", "Não foi possível renderizar", str(e))
        return {"text": c.text, "warnings": c.warnings, "rule_count": c.rule_count, "applied": False}

    @app.get("/api/v1/configs/{cid}/diff")
    def diff(cid: str, against: Optional[str] = None, ctx: Ctx = Depends(perm("policy.read"))):
        r = row(cid)
        new = load(r)
        if against:
            old, base = load(row(against)), against
        elif r["base_document"]:
            old, base = ConfigDocument.parse_raw(r["base_document"]), "BASE (estado na criação do candidato)"
        else:
            old, base = ConfigDocument(), "EMPTY"
        hd = human_diff(old.dict(), new.dict())
        return {"against": base, "pending_changes": len(hd), "human": hd, "technical": technical_diff(old, new)}

    def _risk(cid, request: Request, ctx: Ctx):
        r = row(cid)
        new = load(r)
        old = ConfigDocument.parse_raw(r["base_document"]) if r["base_document"] else None
        peers = [x["peer"] for x in (st.observed.data("ssh_sessions") or [])]
        lock = lockout_analysis(new, ctx.ip, peers)
        rk = risk(old, new, lock)
        return {"risk": rk, "management": {"web_client": ctx.ip, "ssh_sessions": len(peers), "lockout": lock,
                                            "break_glass": "conta local break-glass + console físico"}}

    @app.get("/api/v1/configs/{cid}/risk")
    def get_risk(cid: str, request: Request, ctx: Ctx = Depends(perm("policy.read"))):
        return _risk(cid, request, ctx)

    @app.get("/api/v1/configs/{cid}/network/plan")
    def plan(cid: str, ctx: Ctx = Depends(perm("network.read"))):
        return generate_plan(load(row(cid)))

    @app.get("/api/v1/configs/{cid}/sdwan/ranking")
    def ranking(cid: str, profile: str = "WEB", ctx: Ctx = Depends(perm("network.read"))):
        doc = load(row(cid))
        res = rank(doc, profile, {}, {})
        res["note"] = "SEM MEDIÇÃO — probes ativos aguardam autorização (HARD STOP: tráfego para terceiros)"
        return res

    @app.post("/api/v1/configs/{cid}/sdwan/explain")
    def steer(cid: str, body: SteerIn, ctx: Ctx = Depends(perm("network.read"))):
        doc = load(row(cid))
        try:
            return {"source": "CANDIDATE", **explain_steering(doc, body.src, body.dst, body.proto, body.dport, {}, 
                                                              {l.id: "UP" for l in doc.wan_links}, body.profile, body.in_zone)}
        except ValueError as e:
            raise Problem(422, "VALIDATION", str(e))

    @app.get("/api/v1/configs/{cid}/export")
    def export(cid: str, fmt: str = "json", ctx: Ctx = Depends(perm("policy.read"))):
        doc = load(row(cid))
        if fmt == "nft":
            return {"format": "nft", "content": render(doc).text}
        return {"format": "json", "content": doc.dict()}   # model holds no secrets

    @app.post("/api/v1/configs/{cid}/discard")
    def discard(cid: str, ctx: Ctx = Depends(perm("policy.write")), if_match: Optional[str] = Header(None)):
        """Undo all pending candidate edits (back to the base document). Never touches the host."""
        r = row(cid)
        if not r["base_document"]:
            raise Problem(409, "NO_BASE", "Candidato sem documento base")
        return save(cid, ConfigDocument.parse_raw(r["base_document"]), ctx, "config.discard", if_match=if_match)

    @app.post("/api/v1/configs/{cid}/confirm")
    def confirm(cid: str, ctx: Ctx = Depends(perm("policy.apply"))):
        row(cid)
        raise Problem(409, "NO_PENDING_APPLY", "Nenhuma aplicação aguardando confirmação",
                      "commit-confirmed só existe no LAB (indisponível neste host: HS-1)")

    @app.post("/api/v1/configs/{cid}/rollback")
    def rollback(cid: str, ctx: Ctx = Depends(perm("policy.apply"))):
        row(cid)
        raise Problem(409, "NO_PENDING_APPLY", "Nenhuma aplicação para reverter",
                      "o firewall de produção nunca é alterado (ADOPTION_NOT_AUTHORIZED)")

    # ---------------------------------------------------------------- stage / approvals / apply
    @app.post("/api/v1/configs/{cid}/stage")
    def stage(cid: str, ctx: Ctx = Depends(perm("policy.write"))):
        r = row(cid)
        val = json.loads(r["validation"]) if r["validation"] else None
        if not val or not val["ok"] or val.get("revision") != r["revision"]:
            raise Problem(409, "NOT_VALIDATED", "Valide esta revisão exata do candidato (sem erros) antes de STAGE")
        db.conn().execute("UPDATE config_versions SET state='STAGED', updated_at=? WHERE id=? AND state='CANDIDATE'", (timeutil.iso(), cid))
        audit.write(ctx.username, "config.stage", "SUCCESS", target=cid, source_ip=ctx.ip)
        return view(row(cid))

    @app.post("/api/v1/configs/{cid}/request-apply", status_code=201)
    def request_apply(cid: str, body: ApplyIn, ctx: Ctx = Depends(perm("policy.write"))):
        r = row(cid)
        rid = str(uuid.uuid4())
        db.conn().execute("INSERT INTO change_requests (id,version_id,target,requested_by,status,reason,created_at,revision) "
                          "VALUES (?,?,?,?,?,?,?,?)", (rid, cid, body.target, ctx.username, "PENDING", body.reason, timeutil.iso(), r["revision"]))
        audit.write(ctx.username, "change.request", "SUCCESS", target=cid, reason=body.reason, after={"target": body.target}, source_ip=ctx.ip)
        return {"id": rid, "status": "PENDING"}

    @app.get("/api/v1/approvals")
    def approvals(ctx: Ctx = Depends(perm("policy.read"))):
        c = db.conn()
        out = []
        for r in c.execute("SELECT * FROM change_requests ORDER BY created_at DESC LIMIT 200"):
            d = dict(r)
            d["comments"] = [dict(x) for x in c.execute("SELECT author, body, created_at FROM change_comments WHERE request_id=? ORDER BY id", (r["id"],))]
            out.append(d)
        return {"items": out}

    @app.post("/api/v1/approvals/{rid}/{decision}")
    def decide(rid: str, decision: str, body: DecisionIn, ctx: Ctx = Depends(perm("config.approve"))):
        if decision not in ("approve", "reject"):
            raise Problem(404, "NOT_FOUND", "Decisão inválida")
        reauth(ctx)
        r = db.conn().execute("SELECT * FROM change_requests WHERE id=?", (rid,)).fetchone()
        if not r or r["status"] != "PENDING":
            raise Problem(409, "NOT_PENDING", "Solicitação inexistente ou já decidida")
        if r["requested_by"] == ctx.username:
            raise Problem(403, "FOUR_EYES", "O aprovador deve ser diferente do solicitante")
        status = "APPROVED" if decision == "approve" else "REJECTED"
        with db.tx() as c:
            c.execute("UPDATE change_requests SET status=?, approved_by=?, decided_at=? WHERE id=?", (status, ctx.username, timeutil.iso(), rid))
            if body.comment:
                c.execute("INSERT INTO change_comments (request_id, author, body, created_at) VALUES (?,?,?,?)", (rid, ctx.username, body.comment, timeutil.iso()))
            audit.write(ctx.username, f"change.{decision}", "SUCCESS", target=r["version_id"], approver=ctx.username,
                        reason=body.comment or None, source_ip=ctx.ip, conn=c)
        return {"id": rid, "status": status}

    @app.post("/api/v1/approvals/{rid}/comments", status_code=201)
    def comment(rid: str, body: CommentIn, ctx: Ctx = Depends(perm("policy.read"))):
        if not db.conn().execute("SELECT 1 FROM change_requests WHERE id=?", (rid,)).fetchone():
            raise Problem(404, "NOT_FOUND", "Solicitação inexistente")
        db.conn().execute("INSERT INTO change_comments (request_id, author, body, created_at) VALUES (?,?,?,?)",
                          (rid, ctx.username, body.body, timeutil.iso()))
        audit.write(ctx.username, "change.comment", "SUCCESS", target=rid, source_ip=ctx.ip)
        return {"ok": True}

    @app.post("/api/v1/configs/{cid}/apply")
    def apply(cid: str, body: ApplyIn, request: Request, ctx: Ctx = Depends(perm("policy.apply"))):
        r = row(cid)
        if not body.target.startswith("lab:"):
            audit.write(ctx.username, "config.apply", "DENIED", target=cid, reason=f"{gate.GATE_STATE}: {body.reason}",
                        after={"target": body.target}, source_ip=ctx.ip)
            raise gate.AdoptionNotAuthorized(f"apply ao host de produção bloqueado ({gate.GATE_STATE})")
        netns = gate.assert_lab_target(body.target[4:])
        if r["state"] != "STAGED":
            raise Problem(409, "NOT_STAGED", "Somente candidatos validados e em STAGE podem ser aplicados")
        rk = _risk(cid, request, ctx)
        if rk["management"]["lockout"]["decision"] == "BLOCK_APPLY":
            raise Problem(409, "BLOCK_APPLY", "Esta configuração removeria todos os caminhos conhecidos de gerenciamento", extra=rk)
        if st.settings.four_eyes and not db.conn().execute(
                "SELECT 1 FROM change_requests WHERE version_id=? AND status='APPROVED' AND revision=? AND target=?",
                (cid, r["revision"], body.target)).fetchone():
            raise Problem(409, "APPROVAL_REQUIRED", "Four-eyes ativo: solicite e obtenha aprovação")
        ok, missing = check_links(["veth"])
        audit.write(ctx.username, "config.apply", "UNAVAILABLE", target=cid, reason=body.reason,
                    after={"target": netns, "missing_modules": missing}, source_ip=ctx.ip)
        raise Problem(503, "LAB_UNAVAILABLE", "LAB funcional indisponível neste host",
                      "HS-1: módulo veth não carregado; o fw-control-broker-write não é instalado no firewall de produção. "
                      "Use o LAB externo (PENDING_EXTERNAL_LAB).", extra={"missing_modules": missing, "risk": rk["risk"]})
