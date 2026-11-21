"""Journal -> short-history consumer (independent of the collector; failure never affects the dataplane)."""
import os
import sys
import time

from .analytics import SQLiteHistory
from .journal import Journal
from .settings import get_settings


def main():
    s = get_settings()
    j = Journal(os.path.join(s.state_dir, "journal"))
    h = SQLiteHistory(os.path.join(s.state_dir, "history.db"))
    while True:
        try:
            h.ingest(j)
        except Exception as e:  # record, never crash-loop silently
            j.record_gap("history", f"consumer error: {str(e)[:200]}")
        if "--once" in sys.argv:
            return
        time.sleep(30)


if __name__ == "__main__":
    main()
