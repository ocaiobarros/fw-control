"""VPN client lifecycle — MODEL + DRY RUN (gate VPN_CLIENT_LIFECYCLE = NOT_AUTHORIZED).

The dry-run reproduces EXACTLY the procedure discovered on the host: /usr/local/sbin/mooo-vpn (easy-rsa 3,
PKI /etc/openvpn/infra-pki, EC prime256v1, CRL /etc/openvpn/server/infra-crl.pem, management 127.0.0.1:7505,
profiles /var/lib/mooo-vpn/perfis). Nothing is executed here. The legacy scripts novo-usuario-vpn.sh /
revogar-usuario-vpn.sh point to /etc/openvpn/openvpn-ca, which does not exist on the host, and are NOT modeled.
"""
from __future__ import annotations

import re
from typing import List, Optional

PKI = "/etc/openvpn/infra-pki"
SRV = "/etc/openvpn/server"
CRL = f"{SRV}/infra-crl.pem"
PERFIS = "/var/lib/mooo-vpn/perfis"
LOG = "/var/lib/mooo-vpn/acoes.log"
EASYRSA = "/usr/share/easy-rsa/easyrsa"
PREFIXO = "InfraMais-"
NOME_OK = re.compile(r"^[A-Za-z0-9._-]{2,40}$")
ENV = ("EASYRSA_PKI=/etc/openvpn/infra-pki EASYRSA_BATCH=1 EASYRSA_CERT_EXPIRE=3650 EASYRSA_CRL_DAYS=3650 "
       "EASYRSA_ALGO=ec EASYRSA_CURVE=prime256v1 EASYRSA_DIGEST=sha256")
SOURCE = "/usr/local/sbin/mooo-vpn (funções criar/revogar/publica_crl)"


def cn_de(nome: str) -> str:
    nome = nome.strip()
    if nome.startswith(PREFIXO):
        nome = nome[len(PREFIXO):]
    if not NOME_OK.match(nome):
        raise ValueError("nome inválido: só letras, números, ponto, hífen ou _ (2 a 40)")
    return PREFIXO + nome


def status_of(index: List[dict], cn: str) -> Optional[str]:
    st = None
    for c in index:
        if c.get("common_name") == cn:
            st = c.get("status")
    return st


def dry_run(action: str, nome: str, index: List[dict]) -> dict:
    cn = cn_de(nome)
    st = status_of(index, cn)
    steps, pre = [], []
    if action == "create":
        if st == "VALID":
            return {"executed": False, "possible": False, "cn": cn, "reason": f"{cn} já existe e está ativo", "steps": []}
        if st:
            pre = [{"description": "CN revogado antes: easy-rsa 3 exige remover requisição/chave/cert antigos",
                    "command": f"rm -f {PKI}/reqs/{cn}.req {PKI}/private/{cn}.key {PKI}/issued/{cn}.crt",
                    "files": [f"{PKI}/reqs/{cn}.req", f"{PKI}/private/{cn}.key", f"{PKI}/issued/{cn}.crt"],
                    "effect": "remove artefatos do certificado revogado"}]
        steps = pre + [
            {"description": "Emitir chave EC P-256 + certificado cliente (validade 3650 dias) na PKI infra-pki",
             "command": f"env {ENV} {EASYRSA} build-client-full {cn} nopass",
             "files": [f"{PKI}/private/{cn}.key (0600, chave privada — nunca exibida)", f"{PKI}/issued/{cn}.crt",
                       f"{PKI}/reqs/{cn}.req", f"{PKI}/index.txt (+1 linha V)"],
             "effect": "novo certificado VALID assinado por InfraMais-CA-2026"},
            {"description": "Gerar perfil .ovpn (remote primário/reserva, <ca>, <cert>, <key>, <tls-crypt>)",
             "command": f"install -d -m 0700 {PERFIS} && (perfil {cn}) > {PERFIS}/{cn}.ovpn && chmod 600 {PERFIS}/{cn}.ovpn",
             "files": [f"{PERFIS}/{cn}.ovpn (0600; contém segredos — download auditado, uso único)"],
             "effect": "perfil pronto para entrega por canal privado"},
            {"description": "Registrar ação", "command": f"echo '<data>\\t<quem>\\tcriar {cn}' >> {LOG}",
             "files": [LOG], "effect": "trilha local do mooo-vpn"},
        ]
    elif action == "revoke":
        if st != "VALID":
            return {"executed": False, "possible": False, "cn": cn, "reason": f"{cn} não está ativo ({st or 'inexistente'})", "steps": []}
        steps = [
            {"description": "Revogar certificado na CA", "command": f"env {ENV} {EASYRSA} revoke {cn}",
             "files": [f"{PKI}/index.txt (V→R)"], "effect": "certificado marcado REVOKED"},
            {"description": "Regenerar e publicar a CRL (atômico via .tmp + rename, 0644)",
             "command": f"env {ENV} {EASYRSA} gen-crl && cp {PKI}/crl.pem {CRL}.tmp && chmod 644 {CRL}.tmp && mv {CRL}.tmp {CRL}",
             "files": [f"{PKI}/crl.pem", CRL], "effect": "OpenVPN passa a recusar o CN em novas conexões (crl-verify)"},
            {"description": "Derrubar sessão ativa pela interface de gerência", "command": f"printf 'kill {cn}\\n' | nc 127.0.0.1 7505",
             "files": [], "effect": "desconecta o cliente imediatamente, se conectado"},
            {"description": "Apagar perfil", "command": f"rm -f {PERFIS}/{cn}.ovpn", "files": [f"{PERFIS}/{cn}.ovpn"],
             "effect": "perfil deixa de existir no servidor"},
            {"description": "Registrar ação", "command": f"echo '<data>\\t<quem>\\trevogar {cn}' >> {LOG}",
             "files": [LOG], "effect": "trilha local do mooo-vpn"},
        ]
    else:
        raise ValueError("action deve ser create ou revoke")
    for i, s in enumerate(steps, 1):
        s["order"] = i
    return {"executed": False, "possible": True, "cn": cn, "current_status": st, "procedure_source": SOURCE,
            "gate": "VPN_CLIENT_LIFECYCLE=NOT_AUTHORIZED", "steps": steps}
