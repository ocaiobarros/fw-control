"""REQ P3-03/P3-04 (dry-run create/revoke fiel ao mooo-vpn, nada executado) e I-01/I-03 (Geo/ASN sem dataset = NOT_AVAILABLE)."""
from fwcontrol.analytics import AsnDataset
from fwcontrol.vpn import dry_run

IDX = [{"status": "VALID", "common_name": "InfraMais-ana", "serial": "0A", "expires": "2036-01-01T00:00:00Z", "revoked_at": None},
       {"status": "REVOKED", "common_name": "InfraMais-bob", "serial": "0B", "expires": "2036-01-01T00:00:00Z", "revoked_at": "2026-10-05T00:00:00Z"}]


def test_create_dry_run_matches_procedure_and_executes_nothing():
    r = dry_run("create", "carla", IDX)
    assert r["executed"] is False and r["possible"] is True and r["cn"] == "InfraMais-carla"
    cmds = " ".join(s["command"] for s in r["steps"])
    assert "build-client-full InfraMais-carla nopass" in cmds and "/etc/openvpn/infra-pki" in cmds and "chmod 600" in cmds
    assert dry_run("create", "ana", IDX)["possible"] is False                      # já ativo
    pre = dry_run("create", "bob", IDX)                                            # revogado antes: limpa artefatos do CN
    assert pre["possible"] and "rm -f /etc/openvpn/infra-pki/reqs/InfraMais-bob.req" in pre["steps"][0]["command"]


def test_revoke_dry_run_crl_and_disconnect_on_cert_instance_only():
    r = dry_run("revoke", "ana", IDX)
    assert r["executed"] is False and r["possible"] is True
    cmds = [s["command"] for s in r["steps"]]
    assert any("revoke InfraMais-ana" in c for c in cmds)
    assert any("gen-crl" in c and "mv" in c and "infra-crl.pem" in c for c in cmds)  # publicação atômica da CRL
    assert any("kill InfraMais-ana" in c and "7505" in c for c in cmds)             # gerência da VPN por certificado
    assert dry_run("revoke", "bob", IDX)["possible"] is False                      # já revogado
    assert dry_run("revoke", "zeca", IDX)["possible"] is False                     # inexistente


def test_asn_dataset_absent_is_not_available(tmp_path):
    ds = AsnDataset(str(tmp_path / "nao-existe.tsv"))
    assert ds.available is False and ds.lookup("8.8.8.8") is None
