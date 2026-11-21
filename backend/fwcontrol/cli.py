"""fw-control-admin — administrative CLI (runs locally, never touches the firewall)."""
from __future__ import annotations

import argparse
import json
import os
import re
import secrets
import sys

from .settings import get_settings

SERVICE_USER = "fw-control"
USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{3,64}\Z")  # same rule as the API (UserIn)
WRITE_CMDS = {"bootstrap", "create-admin"}


def _as_service_user(argv):
    """Identity writes must run as the service account: as root the SQLite WAL/SHM files could end up root-owned
    and break the API. Root is re-executed as fw-control; any other account is refused."""
    import pwd
    try:
        svc = pwd.getpwnam(SERVICE_USER)
    except KeyError:
        return None  # dev/test environment without the service account
    if os.geteuid() == svc.pw_uid:
        return None
    if os.geteuid() != 0:
        print(f"Execute como root (sudo): o comando roda como '{SERVICE_USER}'.", file=sys.stderr)
        return 1
    os.execvp("runuser", ["runuser", "-u", SERVICE_USER, "--", sys.executable, "-m", "fwcontrol.cli", *argv])


def main(argv=None):
    p = argparse.ArgumentParser(prog="fw-control-admin")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("bootstrap", help="cria o admin inicial (só em instalação nova) e mostra a senha UMA vez")
    sub.add_parser("verify-audit", help="verifica a cadeia de hash da auditoria")
    sub.add_parser("db-check", help="PRAGMA integrity_check do control.db")
    b = sub.add_parser("backup", help="backup do estado de controle (SQLite online backup)")
    b.add_argument("dest")
    sub.add_parser("gates", help="mostra os adoption gates")
    c = sub.add_parser("create-admin", help="cria um SUPER_ADMIN adicional (reserva) com senha one-time mostrada UMA vez")
    c.add_argument("username")
    c.add_argument("--display-name", default="")
    a = p.parse_args(argv)
    if a.cmd in WRITE_CMDS:
        rc = _as_service_user(sys.argv[1:] if argv is None else argv)
        if rc is not None:
            return rc
    s = get_settings()
    from .db import DB
    from .security import Audit, Identity, SecretBox
    if a.cmd == "gates":
        from . import gate
        print(json.dumps({"state": gate.GATE_STATE, "mode": gate.PRODUCT_MODE, "gates": gate.GATES,
                          "networking": gate.NETWORK_GATES}, indent=1))
        return 0
    db = DB(s.db_path)
    audit = Audit(db)
    if a.cmd == "bootstrap":
        ident = Identity(db, SecretBox(s.key_path), audit)
        pw = ident.bootstrap_admin()
        if pw is None:
            print("Já existem usuários: bootstrap não é repetido (sem senha padrão).", file=sys.stderr)
            return 1
        print("Usuário inicial: admin")
        print(f"Senha one-time: {pw}")
        print("Troca obrigatória no primeiro login e MFA (TOTP) obrigatório para SUPER_ADMIN. Apenas o hash Argon2id foi gravado.")
        return 0
    if a.cmd == "create-admin":
        # The UI cannot create SUPER_ADMIN peers (strict hierarchy: can_grant); host root is the trust anchor here.
        if not USERNAME_RE.match(a.username):
            print("Usuário inválido: 3–64 caracteres [A-Za-z0-9._-].", file=sys.stderr)
            return 2
        if len(a.display_name) > 128:
            print("Nome de exibição: no máximo 128 caracteres.", file=sys.stderr)
            return 2
        if db.conn().execute("SELECT 1 FROM users WHERE username=?", (a.username,)).fetchone():
            print(f"Usuário '{a.username}' já existe: nada foi alterado.", file=sys.stderr)
            return 1
        ident = Identity(db, SecretBox(s.key_path), audit)
        pw = secrets.token_urlsafe(18)
        ident.create_user(a.username, pw, ["SUPER_ADMIN"], a.display_name, must_change=True,
                          actor="cli:root", enforce_policy=False)
        print(f"Usuário: {a.username} (SUPER_ADMIN)")
        print(f"Senha one-time: {pw}")
        print("Troca obrigatória no primeiro login e MFA (TOTP) obrigatório. Apenas o hash Argon2id foi gravado; "
              "evento user.create registrado na auditoria (actor cli:root).")
        return 0
    if a.cmd == "verify-audit":
        r = audit.verify()
        print(json.dumps(r))
        return 0 if r["ok"] else 2
    if a.cmd == "db-check":
        r = db.integrity()
        print(r)
        return 0 if r == "ok" else 2
    if a.cmd == "backup":
        db.backup(a.dest)
        audit.write("cli", "system.backup", "SUCCESS", target=os.path.basename(a.dest))
        print(f"backup: {a.dest} (0600). Restore gera CANDIDATO; nunca aplica firewall.")
        return 0


if __name__ == "__main__":
    sys.exit(main())
