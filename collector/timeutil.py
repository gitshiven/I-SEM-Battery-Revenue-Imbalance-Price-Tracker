"""Small time helpers for the all-island market.

The SEM trading day runs from 23:00 to 23:00 Irish local time. Irish local
time is GMT in winter and IST (UTC+1) in summer, switching on the EU rule:
last Sunday of March at 01:00 UTC, and back on the last Sunday of October at
01:00 UTC. Working it out here keeps us free of a time zone database, which
Windows Python does not ship with.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

UTC = timezone.utc


def _last_sunday(year: int, month: int) -> date:
    # Day 31 exists for both March and October.
    d = date(year, month, 31)
    return d - timedelta(days=(d.weekday() + 1) % 7)


def irish_offset(moment_utc: datetime) -> timedelta:
    """Offset of Irish local time from UTC at a given UTC moment."""
    moment_utc = moment_utc.astimezone(UTC)
    y = moment_utc.year
    start = datetime.combine(_last_sunday(y, 3), datetime.min.time(), UTC) + timedelta(hours=1)
    end = datetime.combine(_last_sunday(y, 10), datetime.min.time(), UTC) + timedelta(hours=1)
    return timedelta(hours=1) if start <= moment_utc < end else timedelta(0)


def to_irish(moment_utc: datetime) -> datetime:
    return (moment_utc.astimezone(UTC) + irish_offset(moment_utc)).replace(tzinfo=None)


def from_irish(local_naive: datetime) -> datetime:
    """Convert a naive Irish local time to an aware UTC datetime."""
    guess = local_naive.replace(tzinfo=UTC)
    return guess - irish_offset(guess - timedelta(hours=1))


def trade_date_of(moment_utc: datetime) -> date:
    """The SEM trading day a UTC moment belongs to (day starts 23:00 local)."""
    local = to_irish(moment_utc)
    return (local + timedelta(hours=1)).date()


def trade_day_bounds(d: date) -> tuple[datetime, datetime]:
    """UTC start and end of trading day d."""
    start = from_irish(datetime.combine(d - timedelta(days=1), datetime.min.time()) + timedelta(hours=23))
    end = from_irish(datetime.combine(d, datetime.min.time()) + timedelta(hours=23))
    return start, end


def half_hours(d: date) -> list[datetime]:
    """Every half-hour period start (UTC) in trading day d. 46, 48 or 50 of them."""
    start, end = trade_day_bounds(d)
    out, t = [], start
    while t < end:
        out.append(t)
        t += timedelta(minutes=30)
    return out


def iso(dt: datetime) -> str:
    return dt.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_iso(s: str) -> datetime:
    s = s.strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    dt = datetime.fromisoformat(s)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def now_utc() -> datetime:
    return datetime.now(UTC)
