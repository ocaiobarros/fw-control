from datetime import timedelta

import pytest

from fwcontrol import timeutil
from fwcontrol.analytics import SQLiteHistory


def test_traffic_history_buckets_sum_and_gaps(tmp_path):
    h = SQLiteHistory(str(tmp_path / "h.db"))
    now = timeutil.now()
    rows = []
    for m in (5, 4, 2):   # amostras a 5, 4 e 2 min atrás (minuto 3 e 1 sem amostra → lacuna)
        ts = timeutil.iso(now - timedelta(minutes=m))
        rows += [(ts, "eth0", 100.0, 10.0, 0, 0, 0, 0), (ts, "eth1", 50.0, 5.0, 0, 0, 0, 0), (ts, "lo", 999.0, 999.0, 0, 0, 0, 0)]
    h.c.executemany("INSERT INTO interface_sample VALUES (?,?,?,?,?,?,?,?)", rows)
    r = h.traffic_history(1)
    filled = [p for p in r["points"] if p["samples"]]
    assert len(r["points"]) == 61 and len(filled) == 3
    assert all(p["rx"] == 150.0 and p["tx"] == 15.0 for p in filled)          # soma sem lo
    assert all(p["rx"] is None for p in r["points"] if not p["samples"])     # lacuna = null, nunca 0
    assert h.traffic_history(1, "eth1")["points"][-3]["rx"] in (50.0, None)
    with pytest.raises(ValueError):
        h.traffic_history(5)


def test_traffic_history_all_per_interface(tmp_path):
    h = SQLiteHistory(str(tmp_path / "h.db"))
    ts = timeutil.iso(timeutil.now() - timedelta(minutes=2))
    h.c.executemany("INSERT INTO interface_sample VALUES (?,?,?,?,?,?,?,?)",
                    [(ts, "eth0", 8000.0, 800.0, 0, 0, 0, 0), (ts, "lo", 1.0, 1.0, 0, 0, 0, 0)])
    r = h.traffic_history_all(1)
    assert set(r["interfaces"]) == {"eth0"}
    e = r["interfaces"]["eth0"]
    assert e["rx_peak"] == 8000.0 and e["rx_bytes_est"] == 8000 * 60 // 8
    assert sum(1 for p in e["points"] if p["rx"] is not None) == 1
