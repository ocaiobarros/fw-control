"""Control-state persistence: SQLite WAL with strict, versioned migrations.
Telemetry/history NEVER lives here."""
from __future__ import annotations

import os
import sqlite3
import threading
from contextlib import contextmanager

MIGRATIONS = [
    # 1 — identity, sessions, audit
    """
    CREATE TABLE users (
        id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, display_name TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL, must_change_password INTEGER NOT NULL DEFAULT 1,
        disabled INTEGER NOT NULL DEFAULT 0, expires_at TEXT, totp_secret_enc BLOB, totp_enabled INTEGER NOT NULL DEFAULT 0,
        totp_last_counter INTEGER NOT NULL DEFAULT 0, failed_logins INTEGER NOT NULL DEFAULT 0, locked_until TEXT,
        password_changed_at TEXT, is_break_glass INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE user_roles (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL,
        PRIMARY KEY (user_id, role)) STRICT;
    CREATE TABLE recovery_codes (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash TEXT NOT NULL, used_at TEXT) STRICT;
    CREATE TABLE sessions (id_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        csrf TEXT NOT NULL, created_at TEXT NOT NULL, last_seen TEXT NOT NULL, expires_at TEXT NOT NULL,
        source_ip TEXT, user_agent TEXT, mfa_ok INTEGER NOT NULL DEFAULT 0, revoked INTEGER NOT NULL DEFAULT 0) STRICT;
    CREATE INDEX sessions_user ON sessions(user_id);
    CREATE TABLE audit (id INTEGER PRIMARY KEY, ts TEXT NOT NULL, actor TEXT NOT NULL, source_ip TEXT, session TEXT,
        action TEXT NOT NULL, target TEXT, before TEXT, after TEXT, result TEXT NOT NULL, reason TEXT, approver TEXT,
        prev_hash TEXT NOT NULL, hash TEXT NOT NULL) STRICT;
    CREATE INDEX audit_ts ON audit(ts);
    CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
    CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
    """,
    # 2 — configuration versions, change requests
    """
    CREATE TABLE config_versions (id TEXT PRIMARY KEY, state TEXT NOT NULL CHECK (state IN
        ('OBSERVED','IMPORTED','CANDIDATE','STAGED','RUNNING','LAST_KNOWN_GOOD','ROLLED_BACK','FAILED')),
        parent_id TEXT REFERENCES config_versions(id), name TEXT NOT NULL, comment TEXT NOT NULL DEFAULT '',
        author TEXT NOT NULL, document TEXT NOT NULL, validation TEXT, rendered TEXT, target TEXT,
        apply_result TEXT, site_id TEXT NOT NULL, node_id TEXT NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
    CREATE TABLE change_requests (id TEXT PRIMARY KEY, version_id TEXT NOT NULL REFERENCES config_versions(id),
        target TEXT NOT NULL, requested_by TEXT NOT NULL, approved_by TEXT, status TEXT NOT NULL CHECK (status IN
        ('PENDING','APPROVED','REJECTED','APPLIED','EXPIRED')), reason TEXT, created_at TEXT NOT NULL, decided_at TEXT) STRICT;
    """,
    # 3 — integrations
    """
    CREATE TABLE webhooks (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, url TEXT NOT NULL, secret_enc BLOB NOT NULL,
        events TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
    CREATE TABLE webhook_deliveries (id INTEGER PRIMARY KEY, webhook_id TEXT NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
        event TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT, next_attempt_at TEXT, created_at TEXT NOT NULL, delivered_at TEXT) STRICT;
    CREATE TABLE kv (k TEXT PRIMARY KEY, v TEXT NOT NULL) STRICT;
    """,
    # 4 — re-authentication window for sensitive actions
    """
    ALTER TABLE sessions ADD COLUMN reauth_at TEXT;
    """,
    # 5 — optimistic locking, drift base, change-request comments
    """
    ALTER TABLE config_versions ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE config_versions ADD COLUMN base_observed_sha TEXT;
    CREATE TABLE change_comments (id INTEGER PRIMARY KEY, request_id TEXT NOT NULL REFERENCES change_requests(id) ON DELETE CASCADE,
        author TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL) STRICT;
    """,
    # 6 — base document of each candidate (pending-changes diff)
    """
    ALTER TABLE config_versions ADD COLUMN base_document TEXT;
    """,
    # 7 — approvals bound to an exact revision (review #12)
    """
    ALTER TABLE change_requests ADD COLUMN revision INTEGER;
    """,
    "ALTER TABLE audit ADD COLUMN proxy_ip TEXT"
]


class DB:
    def __init__(self, path: str):
        self.path = path
        self._local = threading.local()
        d = os.path.dirname(path)
        if d:
            os.makedirs(d, mode=0o750, exist_ok=True)
        self.migrate()

    def conn(self) -> sqlite3.Connection:
        c = getattr(self._local, "c", None)
        if c is None:
            new = not os.path.exists(self.path)
            c = sqlite3.connect(self.path, timeout=10, isolation_level=None, check_same_thread=False)
            if new:
                os.chmod(self.path, 0o600)
            c.row_factory = sqlite3.Row
            c.execute("PRAGMA journal_mode=WAL")
            c.execute("PRAGMA foreign_keys=ON")
            c.execute("PRAGMA synchronous=FULL")
            c.execute("PRAGMA busy_timeout=10000")
            self._local.c = c
        return c

    @contextmanager
    def tx(self):
        c = self.conn()
        c.execute("BEGIN IMMEDIATE")
        try:
            yield c
            c.execute("COMMIT")
        except BaseException:
            c.execute("ROLLBACK")
            raise

    def migrate(self):
        c = self.conn()
        c.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)")
        done = {r[0] for r in c.execute("SELECT version FROM schema_migrations")}
        for i, sql in enumerate(MIGRATIONS, start=1):
            if i in done:
                continue
            c.execute("BEGIN IMMEDIATE")
            try:
                for stmt in _split(sql):
                    c.execute(stmt)
                c.execute("INSERT INTO schema_migrations VALUES (?, datetime('now'))", (i,))
                c.execute("COMMIT")
            except BaseException:
                c.execute("ROLLBACK")
                raise

    def integrity(self) -> str:
        return self.conn().execute("PRAGMA integrity_check").fetchone()[0]

    def backup(self, dest: str):
        d = sqlite3.connect(dest)
        with d:
            self.conn().backup(d)
        d.close()
        os.chmod(dest, 0o600)


def _split(sql: str):
    """Split migration SQL on ';' at statement level, keeping trigger bodies intact."""
    out, buf, depth = [], [], 0
    for line in sql.strip().splitlines():
        buf.append(line)
        up = line.upper()
        if " BEGIN " in up or up.rstrip().endswith("BEGIN"):
            depth += 1
        if up.strip().startswith("END") or " END;" in up:
            depth = max(0, depth - 1)
        if line.rstrip().endswith(";") and depth == 0:
            out.append("\n".join(buf))
            buf = []
    if "".join(buf).strip():
        out.append("\n".join(buf))
    return out
