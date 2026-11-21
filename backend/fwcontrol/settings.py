"""Runtime settings (environment driven). No secrets in this module."""
import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    state_dir: str = os.environ.get("FWC_STATE_DIR", "/var/lib/fw-control")
    observed_dir: str = os.environ.get("FWC_OBSERVED_DIR", "/var/lib/fw-control/observed")
    broker_socket: str = os.environ.get("FWC_BROKER_SOCKET", "/run/fw-control/broker.sock")
    secure_cookies: bool = os.environ.get("FWC_SECURE_COOKIES", "1") == "1"
    session_idle_s: int = int(os.environ.get("FWC_SESSION_IDLE", "1800"))
    session_abs_s: int = int(os.environ.get("FWC_SESSION_ABSOLUTE", "43200"))
    four_eyes: bool = os.environ.get("FWC_FOUR_EYES", "0") == "1"
    site_id: str = os.environ.get("FWC_SITE_ID", "local")
    node_id: str = os.environ.get("FWC_NODE_ID", os.uname().nodename)

    @property
    def db_path(self):
        return os.path.join(self.state_dir, "control.db")

    @property
    def key_path(self):
        return os.path.join(self.state_dir, "secret.key")


def get_settings() -> Settings:
    return Settings()
