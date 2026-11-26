"""Read location history from the OwnTracks Recorder HTTP API.

The Recorder sits behind nginx basic auth. Settings come from the environment, or
from ../.env for local runs (see ../.env.example); in CI they are repository secrets:

  OWNTRACKS_URL       e.g. https://example.org/owntracks (the API is <url>/api/0/...)
  OWNTRACKS_USER      Recorder user, also the basic-auth login
  OWNTRACKS_DEVICE    Recorder device name
  OWNTRACKS_PASSWORD  basic-auth password

Only the fields the pipeline needs are requested (FIELDS), so addresses, Wi-Fi
names and the rest never leave the server. Each calendar month is one request.
Finished months are cached in ../data/raw/owntracks/ (gitignored); the current
month is always fetched again. Times sent to the API are UTC.
"""

from __future__ import annotations

import base64
import json
import os
import sys
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env"
CACHE_DIR = ROOT / "data" / "raw" / "owntracks"

#: Arrival in Salzburg (the Journey chapter starts 2026-09). Earlier months are not fetched.
HISTORY_START = date(2026, 9, 1)
FIELDS = "lat,lon,tst,acc,vel,motionactivities"


@dataclass(frozen=True)
class Config:
    url: str
    user: str
    device: str
    password: str


def load_env(path: Path = ENV_FILE) -> None:
    """Minimal .env reader: KEY=VALUE lines, # comments. Real env vars win."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def config() -> Config | None:
    """Settings from the environment (after .env), or None if any is missing."""
    load_env()
    names = ("OWNTRACKS_URL", "OWNTRACKS_USER", "OWNTRACKS_DEVICE", "OWNTRACKS_PASSWORD")
    values = [os.environ.get(n, "").strip() for n in names]
    if not all(values):
        return None
    url, user, device, password = values
    return Config(url.rstrip("/"), user, device, password)


def month_starts(start: date, end: date) -> list[date]:
    """First day of every month from start's month to end's month, inclusive."""
    months, m = [], start.replace(day=1)
    while m <= end:
        months.append(m)
        m = (m + timedelta(days=32)).replace(day=1)
    return months


def fetch_month(cfg: Config, month: date) -> list[dict]:
    """All points recorded in one calendar month (UTC)."""
    next_month = (month + timedelta(days=32)).replace(day=1)
    last_second = datetime.combine(next_month, datetime.min.time()) - timedelta(seconds=1)
    query = urllib.parse.urlencode(
        {
            "user": cfg.user,
            "device": cfg.device,
            "from": f"{month:%Y-%m-%d}T00:00:00",
            "to": f"{last_second:%Y-%m-%dT%H:%M:%S}",
            "format": "json",
            "fields": FIELDS,
        }
    )
    req = urllib.request.Request(f"{cfg.url}/api/0/locations?{query}")
    token = base64.b64encode(f"{cfg.user}:{cfg.password}".encode()).decode()
    req.add_header("Authorization", f"Basic {token}")
    with urllib.request.urlopen(req, timeout=120) as resp:
        body = json.load(resp)
    return body.get("data", [])


def load_locations(cfg: Config, refresh: bool = False, today: date | None = None) -> list[dict]:
    """Every point since HISTORY_START, sorted by time, de-duplicated."""
    today = today or datetime.now(UTC).date()
    current = today.replace(day=1)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    points: dict[int, dict] = {}
    for month in month_starts(HISTORY_START, today):
        cache = CACHE_DIR / f"{month:%Y-%m}.json"
        if cache.exists() and month < current and not refresh:
            rows = json.loads(cache.read_text(encoding="utf-8"))
            source = "cache"
        else:
            rows = fetch_month(cfg, month)
            cache.write_text(json.dumps(rows), encoding="utf-8")
            source = "api"
        print(f"  {month:%Y-%m}: {len(rows):6d} points ({source})", file=sys.stderr)
        for r in rows:
            if "tst" in r and "lat" in r and "lon" in r:
                points[r["tst"]] = r
    return [points[t] for t in sorted(points)]
