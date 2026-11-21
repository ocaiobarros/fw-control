"""fw-control-admin — administrative CLI (runs locally, never touches the firewall)."""
from __future__ import annotations

import argparse
import json
import os
import sys

from .settings import get_settings


def main(argv=None):
    p = argparse.ArgumentParser(prog="fw-control-admin")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("bootstrap", help="cria o admin inicial (só em instalação nova) e mostra a senha UMA vez")
    sub.add_parser("verify-audit", help="verifica a cadeia de hash da auditoria")
    sub.add_parser("db-check", help="PRAGMA integrity_check do control.db")
    b = sub.add_parser("backup", help="backup do estado de controle (SQLite online backup)")
    b.add_argument("dest")
    sub.add_parser("gates", help="mostra os adoption gates")
    a = p.parse_args(argv)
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
