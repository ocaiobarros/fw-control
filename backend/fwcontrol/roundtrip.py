"""Round-trip proof: imported table -> rendered text -> load in throwaway netns -> nft -j -> compare.

Runs ONLY inside `unshare --net` (a fresh, empty network namespace that disappears with the
process). The production namespace is never touched.
"""
from __future__ import annotations

import json
import shutil
import subprocess
from typing import Dict, List

from .importer import ImportedRuleset, render_table

VOLATILE = {"handle", "counter"}


def _norm_expr(e):
    if isinstance(e, dict):
        return {k: _norm_expr(v) for k, v in e.items() if k not in ("packets", "bytes")}
    if isinstance(e, list):
        return [_norm_expr(x) for x in e]
    return e


def _rules_of(data, family, table) -> Dict[str, List]:
    out = {}
    for it in data.get("nftables", []):
        if "chain" in it and it["chain"]["family"] == family and it["chain"]["table"] == table:
            c = it["chain"]
            out.setdefault(c["name"], {"hook": [c.get("type"), c.get("hook"), c.get("prio"), c.get("policy")], "rules": []})
        if "rule" in it and it["rule"]["family"] == family and it["rule"]["table"] == table:
            r = it["rule"]
            out[r["chain"]]["rules"].append({"expr": _norm_expr(r["expr"]), "comment": r.get("comment")})
    return out


def roundtrip(rs: ImportedRuleset, original_json: dict) -> List[dict]:
    results = []
    unshare, nft = shutil.which("unshare"), shutil.which("nft")
    for t in rs.tables:
        text, opaque = render_table(t)
        res = {"table": f"{t.family} {t.name}", "owner": t.manager, "opaque_rules": opaque}
        if opaque:
            res.update(status="NOT_REPRESENTABLE", detail=f"{len(opaque)} regra(s) OPAQUE; preservar como UNMANAGED")
            results.append(res)
            continue
        from .kmod_guard import check_ruleset
        ok, missing = check_ruleset(text)
        if not ok:
            res.update(status="NOT_RUN", detail=f"HARD_STOP_MODULE_REQUIRED: {missing}")
            results.append(res)
            continue
        p = subprocess.run([unshare, "--net", "--", "sh", "-c", f'{nft} -f - && {nft} -j list table {t.family} {t.name}'],
                           input=text, capture_output=True, text=True, timeout=30)
        if p.returncode != 0:
            res.update(status="RENDER_FAIL", detail=p.stderr[-800:])
            results.append(res)
            continue
        a = _rules_of(original_json, t.family, t.name)
        b = _rules_of(json.loads(p.stdout), t.family, t.name)
        diffs = []
        for ch in sorted(set(a) | set(b)):
            if a.get(ch, {}).get("hook") != b.get(ch, {}).get("hook"):
                diffs.append(f"{ch}: hook/policy {a.get(ch, {}).get('hook')} != {b.get(ch, {}).get('hook')}")
            ra, rb = a.get(ch, {}).get("rules", []), b.get(ch, {}).get("rules", [])
            for i in range(max(len(ra), len(rb))):
                if i >= len(ra) or i >= len(rb) or ra[i] != rb[i]:
                    diffs.append(f"{ch}[{i}]: {json.dumps(ra[i] if i < len(ra) else None)[:200]} != "
                                 f"{json.dumps(rb[i] if i < len(rb) else None)[:200]}")
        res.update(status="EQUIVALENT" if not diffs else "DIFFERENT", detail=diffs[:20])
        results.append(res)
    return results
