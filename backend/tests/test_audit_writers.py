from fwcontrol import audit_writers as aw

LOG = [
    'type=NETFILTER_CFG msg=audit(1795318710.933:124028): table=mooo_input6:2 family=10 entries=8 op=nft_register_chain pid=1218235 subj=unconfined comm="nft"',
    'type=SYSCALL msg=audit(1795318710.933:124028): arch=c000003e syscall=46 success=yes exit=1648 ppid=1218234 pid=1218235 auid=0 uid=0 comm="nft" exe="/usr/sbin/nft" key=(null)',
    # ordem invertida (SYSCALL antes), lançado por serviço (auid unset)
    'type=SYSCALL msg=audit(1795318800.000:5): arch=c000003e syscall=46 success=yes ppid=900 pid=901 auid=4294967295 uid=0 comm="iptables" exe="/usr/sbin/xtables-nft-multi"',
    'type=NETFILTER_CFG msg=audit(1795318800.000:5): table=filter:9 family=2 entries=3 op=nft_register_rule pid=901 comm="iptables"',
    'type=SYSCALL msg=audit(1795318700.000:1): arch=c000003e syscall=59 success=yes ppid=1 pid=900 auid=4294967295 uid=0 comm="tailscaled" exe="/usr/sbin/tailscaled"',
    # sem SYSCALL correspondente
    'type=NETFILTER_CFG msg=audit(1795318900.000:7): table=mooo_emerg:3 family=2 entries=1 op=nft_register_rule pid=5 comm="nft"',
]


def test_parse_joins_syscall_both_orders_and_never_keeps_argv():
    ev = aw.parse_audit(LOG)
    assert [e["table"] for e in ev] == ["mooo_input6", "filter", "mooo_emerg"]
    assert ev[0]["exe"] == "/usr/sbin/nft" and ev[0]["launched_by"] == "login-session" and ev[0]["auid"] == "root"
    assert ev[1]["launched_by"] == "service" and ev[1]["auid"] is None and ev[1]["parent_exe"] == "/usr/sbin/tailscaled"
    assert ev[2]["launched_by"] == "UNKNOWN" and "exe" not in ev[2]
    assert not any("proctitle" in e or "argv" in e for e in ev)


def test_summarize_per_table_includes_unchanged_tables():
    s = aw.summarize(aw.parse_audit(LOG), [], ["mooo_input6", "mooo_wifi"])
    rows = {t["table"]: t for t in s["tables"]}
    assert rows["mooo_wifi"]["observed_change"] is False and rows["mooo_wifi"]["writers"] == []
    assert rows["filter"]["writers"][0]["parent_exe"] == "/usr/sbin/tailscaled"
    assert rows["mooo_input6"]["writers"][0]["ops"] == {"nft_register_chain": 1}


def test_netlink_holders_from_fake_proc(tmp_path):
    (tmp_path / "net").mkdir()
    (tmp_path / "net" / "netlink").write_text(
        "sk Eth Pid Groups Rmem Wmem Dump Locks Drops Inode\n"
        "ffff 12 0 0 0 0 0 2 0 1518\n"
        "ffff 12 4242 0 0 0 0 2 0 777\n"
        "ffff 0 4242 0 0 0 0 2 0 778\n")
    d = tmp_path / "4242"
    (d / "fd").mkdir(parents=True)
    (d / "fd" / "3").symlink_to("socket:[777]")
    (d / "comm").write_text("conntrack\n")
    (d / "cgroup").write_text("0::/system.slice/farmtech-conns.service\n")
    h = aw.netlink_holders(str(tmp_path))
    assert h == [{"pid": "4242", "comm": "conntrack", "unit": "farmtech-conns.service", "alive": True, "sockets": 1, "basis": "fd"}]


def test_changes_inside_unshare_netns_are_not_production():
    log = [
        'type=SYSCALL msg=audit(1795393953.100:10): arch=c000003e syscall=59 success=yes ppid=50 pid=60 auid=1001 uid=0 comm="unshare" exe="/usr/bin/unshare"',
        'type=SYSCALL msg=audit(1795393953.101:11): arch=c000003e syscall=59 success=yes ppid=50 pid=60 auid=1001 uid=0 comm="sh" exe="/usr/bin/dash"',
        'type=SYSCALL msg=audit(1795393953.102:12): arch=c000003e syscall=59 success=yes ppid=60 pid=61 auid=1001 uid=0 comm="nft" exe="/usr/sbin/nft"',
        'type=NETFILTER_CFG msg=audit(1795393953.103:13): table=mooo_input:2 family=2 entries=46 op=nft_register_chain pid=61 comm="nft"',
        'type=SYSCALL msg=audit(1795393953.103:13): arch=c000003e syscall=46 success=yes ppid=60 pid=61 auid=1001 uid=0 comm="nft" exe="/usr/sbin/nft"',
    ] + LOG
    ev = aw.parse_audit(log)
    assert ev[0]["netns"] == "isolated" and ev[0]["parent_exe"] == "/usr/bin/dash"
    s = aw.summarize(ev, [])
    assert s["isolated_netns_events"] == 1 and s["events"] == 3
    assert "mooo_input" not in {t["table"] for t in s["tables"] if t["observed_change"]}
