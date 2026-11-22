"""REQ B-01..B-06: journald read-only, ring limitado, filtros e paginação no servidor, limites de custo."""
import json

from fwcontrol import hostlog
from fwcontrol.hostlog import HostLogRing, parse_journal_json


def _j(ts, unit, prio, msg, cur=None, boot="b1"):
    return json.dumps({"__REALTIME_TIMESTAMP": str(ts), "__CURSOR": cur or f"c{ts}", "_SYSTEMD_UNIT": unit, "PRIORITY": str(prio),
                       "MESSAGE": msg, "_BOOT_ID": boot, "SYSLOG_IDENTIFIER": unit.split(".")[0]})


def test_parse_handles_bytes_and_kernel():
    e = parse_journal_json(json.dumps({"__REALTIME_TIMESTAMP": "5", "__CURSOR": "x", "SYSLOG_IDENTIFIER": "kernel", "PRIORITY": "4", "MESSAGE": [104, 105]}))[0]
    assert e["unit"] == "kernel" and e["message"] == "hi" and e["priority"] == 4


def test_ring_dedup_and_query(tmp_path):
    r = HostLogRing(str(tmp_path))
    batch = "\n".join([_j(1, "openvpn-server@infra.service", 6, "client connected"), _j(2, "unbound.service", 3, "error resolving"),
                       _j(3, "ssh.service", 6, "Accepted publickey"), _j(4, "openvpn-server@infra.service", 4, "TLS warning")])
    assert r.ingest(parse_journal_json(batch)) == 4
    assert r.ingest(parse_journal_json(batch)) == 0                                  # janela sobreposta: nada duplicado
    assert HostLogRing(str(tmp_path)).ingest(parse_journal_json(batch)) == 0          # nem após reinício do coletor
    q = hostlog.query(str(tmp_path), unit="openvpn-server@infra.service")
    assert [e["ts_us"] for e in q["items"]] == [4, 1]                                 # mais recente primeiro
    assert [e["message"] for e in hostlog.query(str(tmp_path), max_priority=3)["items"]] == ["error resolving"]
    assert hostlog.query(str(tmp_path), text="PUBLICKEY")["items"][0]["unit"] == "ssh.service"
    page = hostlog.query(str(tmp_path), limit=2)
    assert len(page["items"]) == 2 and page["next_before_us"] == 3
    assert [e["ts_us"] for e in hostlog.query(str(tmp_path), before_us=3)["items"]] == [2, 1]
    assert {u["unit"] for u in hostlog.units(str(tmp_path))} == {"openvpn-server@infra.service", "unbound.service", "ssh.service"}


def test_limits_are_bounded(tmp_path):
    q = hostlog.query(str(tmp_path), limit=10_000)
    assert q["limits"]["max_limit"] == 500 and q["limits"]["max_scan"] > 0 and q["limits"]["timeout_s"] <= 5
