from fwcontrol.collector import read_link_speeds
from fwcontrol.observed import _speed


def test_read_link_speeds_fake_sysfs(tmp_path):
    for n, sp, dup, phys in [("eth0", "1000", "full", True), ("eth1", "-1", "unknown", True), ("tun0", "10000", "full", False), ("lo", None, None, False)]:
        d = tmp_path / n
        d.mkdir()
        if sp is not None:
            (d / "speed").write_text(sp + "\n")
            (d / "duplex").write_text(dup + "\n")
        if phys:
            (d / "device").mkdir()
    s = read_link_speeds(str(tmp_path))
    assert s["eth0"] == {"speed": 1000, "duplex": "full", "physical": True}
    assert s["lo"]["speed"] is None


def test_speed_rules():
    sp = {"eth0": {"speed": 1000, "duplex": "full", "physical": True}, "eth1": {"speed": -1, "duplex": "unknown", "physical": True},
          "tun0": {"speed": 10000, "duplex": "full", "physical": False}}
    assert _speed("eth0", "physical", None, sp)["speed_mbps"] == 1000
    assert _speed("eth1", "physical", None, sp) == {"speed_mbps": None, "duplex": None, "speed_note": "sem link"}
    assert _speed("tun0", "tun", None, sp)["speed_mbps"] is None                   # valor nominal de túnel não é velocidade
    assert _speed("eth0.20", "vlan", "eth0", sp)["speed_note"] == "herdada de eth0"
    assert _speed("x", "physical", None, {})["speed_note"] == "não coletado"
