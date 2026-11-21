from datetime import datetime, timedelta, timezone


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime | None = None) -> str:
    """RFC 3339 UTC timestamp (internal representation)."""
    return (dt or now()).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def parse(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=timezone.utc)


def later(seconds: int) -> str:
    return iso(now() + timedelta(seconds=seconds))


def parse_any(s: str) -> datetime:
    """Strict RFC 3339 (date-time or date). Raises ValueError on anything else."""
    s = s.strip()
    if len(s) > 40:
        raise ValueError("timestamp too long")
    if len(s) == 10:
        return datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if d.tzinfo is None:
        raise ValueError("timezone required")
    return d.astimezone(timezone.utc)
