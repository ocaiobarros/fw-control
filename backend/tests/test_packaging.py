import glob, os, re, subprocess
import pytest

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
FORBIDDEN = re.compile(r"\b(nft|iptables|ip6tables|ufw|netplan|modprobe|insmod|rmmod|tc\s|conntrack\s+-[FD]|sysctl\s+-w|"
                       r"ip\s+(route|rule|link|addr)|systemctl\s+(restart|reload|stop|start)\s+(?!.*fw-control))")


def test_install_scripts_never_touch_network():
    for f in [os.path.join(ROOT, "packaging/debian", n) for n in ("postinst", "prerm", "postrm")]:
        body = open(f).read()
        code = "\n".join(l for l in body.splitlines() if not l.lstrip().startswith("#") and "echo" not in l)
        assert not FORBIDDEN.search(code), f
    for f in glob.glob(os.path.join(ROOT, "packaging/systemd/*")):
        body = open(f).read()
        assert "0.0.0.0" not in body and "--host 127.0.0.1" in body if "api" in f else True


def test_units_bind_loopback_and_have_no_caps_except_helper():
    for f in glob.glob(os.path.join(ROOT, "packaging/systemd/*.service")):
        b = open(f).read()
        if "snapshot-helper" in f:
            assert "CapabilityBoundingSet=CAP_NET_ADMIN CAP_BPF" in b
        elif "linkmon" in f:                                               # só ping (CAP_NET_RAW), rede restrita
            assert "CapabilityBoundingSet=CAP_NET_RAW\n" in b and "NoNewPrivileges=yes" in b and "IPAddressDeny=any" in b
        elif any(k in f for k in ("apply-helper", "fw-control-rules")):   # escrita das regras do painel (owner 2026-12-02)
            assert "CapabilityBoundingSet=CAP_NET_ADMIN\n" in b and "NoNewPrivileges=yes" in b
            assert "ProtectKernelModules=yes" in b and "IPAddressDeny=any" in b
        else:
            assert "CapabilityBoundingSet=\n" in b and "NoNewPrivileges=yes" in b
    assert "listen 127.0.0.1:8743" in open(os.path.join(ROOT, "packaging/nginx/fw-control.conf")).read()


def test_deb_excludes_write_broker():
    debs = glob.glob(os.path.join(ROOT, "dist/*.deb"))
    if not debs:
        pytest.skip("deb not built")
    out = subprocess.run(["dpkg-deb", "-c", debs[0]], capture_output=True, text=True).stdout
    assert "broker_write" not in out and "/tests/" not in out


def test_proxy_headers_hardening():
    unit = open(os.path.join(ROOT, "packaging/systemd/fw-control-api.service")).read()
    assert "--no-proxy-headers" in unit                      # review #2
    conf = open(os.path.join(ROOT, "packaging/nginx/fw-control.conf")).read()
    assert conf.count("proxy_set_header X-Forwarded-For $remote_addr;") == 2


def test_runtime_dir_traversable_by_service_group():
    """collector (user fw-control) must traverse /run/fw-control to reach the helper socket (found on first start)."""
    t = open(os.path.join(ROOT, "packaging/tmpfiles/fw-control.conf")).read().split()
    assert t[:5] == ["d", "/run/fw-control", "0750", "root", "fw-control"]
