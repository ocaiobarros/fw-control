from fwcontrol import rule_hits as rh


def test_usage_needs_time_and_increase():
    s = rh.update({}, {"a": 0, "b": 5, "c": None}, 1000)
    assert set(s) == {"a", "b"}                                           # sem contador não entra
    assert rh.classify(s["a"], 1000)["usage"] == "NOT_ENOUGH_DATA"      # 0 instantâneo NÃO é unused
    s = rh.update(s, {"a": 0, "b": 9}, 1060)
    assert rh.classify(s["b"], 1060) == {"usage": "ACTIVE", "last_hit": 1060, "observed_s": 60}
    s2 = rh.update(s, {"a": 0, "b": 9}, 1000 + rh.UNUSED_MIN_S)
    assert rh.classify(s2["a"], 1000 + rh.UNUSED_MIN_S)["usage"] == "UNUSED"
    assert rh.classify(s2["b"], 1000 + rh.UNUSED_MIN_S)["last_hit"] == 1060
    s3 = rh.update(s2, {"b": 2}, 2000 + rh.UNUSED_MIN_S)               # reload: contador caiu → nova base, regra 'a' sumiu
    assert "a" not in s3 and s3["b"]["reset"] and rh.classify(s3["b"], 2000 + rh.UNUSED_MIN_S)["usage"] == "NOT_ENOUGH_DATA"
    assert rh.classify(None, 0)["usage"] == "NO_COUNTER"
