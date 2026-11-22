# VPN_CLIENT_LIFECYCLE — Readiness (VPN por certificado `infra`)

**READY_FOR_OWNER_REVIEW: NO** — o dry-run é fiel ao procedimento real e está testado, mas o teste de LAB (perfil gerado, conectar, revogar,
provar que o revogado não reconecta) depende do LAB (HS-1 / LAB externo). Nenhuma escrita na VPN real foi feita ou habilitada.

## Procedimento manual atual (fonte: `/usr/local/sbin/mooo-vpn`, docs/05-vpn.md)
- PKI easy-rsa 3 em `/etc/openvpn/infra-pki` (EC prime256v1, validade 3650 dias, `nopass`); CA `InfraMais-CA-2026` até 2036-10-02.
- Perfis em `/var/lib/mooo-vpn/perfis/<CN>.ovpn` (0600) com `<ca> <cert> <key> <tls-crypt>`; log `/var/lib/mooo-vpn/acoes.log`.
- CRL publicada em `/etc/openvpn/server/infra-crl.pem` (cópia atômica), `crl-verify` ativo; gerência 127.0.0.1:7505.

## CREATE — manual × dry-run do FIREWALL CONTROL
| Passo | mooo-vpn (manual) | Dry-run do produto | Arquivos |
|---|---|---|---|
| CN revogado antes | remove req/key/crt antigos | idem (`rm -f reqs/ private/ issued/` do CN) | `infra-pki/{reqs,private,issued}` |
| Emitir | `easyrsa build-client-full <CN> nopass` | idem, mesmo ENV/PKI | `issued/<CN>.crt`, `private/<CN>.key`, `index.txt`, `serial` |
| Perfil | gera `.ovpn` com remotes primário/reserva | idem, `chmod 600` | `/var/lib/mooo-vpn/perfis/<CN>.ovpn` |
| Registro | linha em `acoes.log` | idem | `acoes.log` |
Teste: `tests/test_p3_geo.py::test_create_dry_run_matches_procedure_and_executes_nothing`.

## REVOKE — manual × dry-run
| Passo | manual | dry-run | Efeito |
|---|---|---|---|
| Revogar | `easyrsa revoke <CN>` | idem | `index.txt` R |
| CRL | `gen-crl` + cópia atômica 0644 | idem (`.tmp` + `mv`) | `infra-crl.pem` |
| Sessão | `kill <CN>` na gerência 7505 | idem | cliente desconectado; com `crl-verify` não reconecta |
| Perfil | apagar `.ovpn` | idem | — |
Teste: `tests/test_p3_geo.py::test_revoke_dry_run_crl_and_disconnect_on_cert_instance_only`.

## .ovpn no LAB
**BLOCKED_EXTERNAL**: comparar o perfil gerado no LAB com o atual (sem segredos de produção) exige o LAB.

## Plano de backup da PKI (não executado contra produção)
| O quê | Caminho | Permissão |
|---|---|---|
| CA (cert + chave privada) | `ca.crt`, `private/ca.key` | 600 root |
| Chaves/certs emitidos | `private/`, `issued/`, `certs_by_serial/`, `reqs/` | 700/600 root |
| Banco da CA | `index.txt`, `index.txt.attr`, `serial` (+ `.old`) | 600 root |
| CRL | `crl.pem`, `/etc/openvpn/server/infra-crl.pem` | 644 |
| tls-crypt | `/etc/openvpn/server/infra-tc.key` | 600 root |
1. `tar --numeric-owner -cpzf /root/backup/infra-pki-$(date +%F).tgz -C /etc/openvpn infra-pki server/infra-tc.key server/infra-crl.pem`
2. Cifrar (`gpg --symmetric` ou `age`) e guardar fora do firewall; anotar `sha256sum`.
3. **Validação:** em máquina isolada, `tar -tzf` + `openssl x509 -in ca.crt -noout -enddate` + `openssl crl -in crl.pem -noout -nextupdate`
   + conferir que `index.txt` tem o mesmo número de linhas V/R do painel (40 V / 1 R em 2026-11-21).
4. **Restore:** parar `openvpn-server@infra` (janela combinada com o Caio), extrair preservando dono/permissão, `systemctl start`.

## Teste de LAB pendente (P3-07)
create client → baixar perfil → conectar → IP atribuído/rotas/DNS → desconectar → revoke → atualizar CRL → provar que não reconecta.
Requer HS-1 aprovado (veth) ou LAB externo. Até lá o gate permanece **NOT_AUTHORIZED** e a UI oferece apenas **Simular**.
