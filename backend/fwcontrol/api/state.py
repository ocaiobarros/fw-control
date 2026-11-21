"""Process-wide service container (constructed once by create_app)."""
import os

from ..analytics import AsnDataset, SQLiteHistory
from ..db import DB
from ..journal import Journal
from ..observed import ObservedRepo
from ..security import Audit, Identity, SecretBox
from ..settings import Settings
from .core import RateLimiter


class State:
    def __init__(self, s: Settings):
        self.settings = s
        self.db = DB(s.db_path)
        self.box = SecretBox(s.key_path)
        self.audit = Audit(self.db)
        self.identity = Identity(self.db, self.box, self.audit, s.session_idle_s, s.session_abs_s)
        self.observed = ObservedRepo(s.observed_dir)
        self.journal = Journal(os.path.join(s.state_dir, "journal"))
        self.history = SQLiteHistory(os.path.join(s.state_dir, "history.db"))
        self.asn = AsnDataset(os.path.join(s.state_dir, "datasets", "ip2asn-combined.tsv"))
        self.limiter = RateLimiter()
