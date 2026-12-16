"""Fetchers for the free public data behind the tracker.

SEMO (the market operator) publishes a JSON reports API and downloadable
result files. EirGrid's Smart Grid Dashboard has an undocumented JSON feed
that drops requests now and then, so everything here retries gently and the
grid data is treated as optional.
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta
from typing import Iterable

from .timeutil import UTC, from_irish, iso, parse_iso

USER_AGENT = "isem-battery-tracker/1.0 (open source data collector)"
SEMO_API = "https://reports.sem-o.com/api/v1"
SEMO_DOCS = "https://reports.sem-o.com/documents"
SGD_API = "https://www.smartgriddashboard.com/DashboardService.svc/data"


class FetchError(RuntimeError):
    pass


def _open(url: str, timeout: int):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    return urllib.request.urlopen(req, timeout=timeout)


def http_get_text(url: str, *, retries: int = 4, timeout: int = 45) -> str:
    delay = 2.0
    last: Exception | None = None
    for attempt in range(retries):
        try:
            with _open(url, timeout) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as e:
            last = e
            if e.code < 500 and e.code != 429:
                break
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last = e
        if attempt < retries - 1:
            time.sleep(delay)
            delay *= 2
    raise FetchError(f"GET failed after {retries} tries: {url} ({last})")


def http_get_json(url: str, **kw) -> dict:
    text = http_get_text(url, **kw)
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        raise FetchError(f"Not JSON from {url}: {text[:120]!r}") from e


def http_iter_lines(url: str, *, retries: int = 4, timeout: int = 60) -> Iterable[str]:
    """Stream a text file line by line so we can stop reading early."""
    delay = 2.0
    last: Exception | None = None
    for attempt in range(retries):
        try:
            resp = _open(url, timeout)
            break
        except urllib.error.HTTPError as e:
            last = e
            if e.code < 500 and e.code != 429:
                raise FetchError(f"GET {url} returned {e.code}") from e
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last = e
        if attempt < retries - 1:
            time.sleep(delay)
            delay *= 2
    else:
        raise FetchError(f"GET failed after {retries} tries: {url} ({last})")
    with resp:
        for raw in resp:
            yield raw.decode("utf-8", errors="replace").rstrip("\r\n")


# ---------------------------------------------------------------- SEMO


def _q(params: dict) -> str:
    return urllib.parse.urlencode(params, safe=":")


def semo_dynamic(report: str, start_utc: datetime, end_utc: datetime) -> list[dict]:
    """Rows of a SEMO dynamic report (for example BM-026) between two UTC times."""
    rows: list[dict] = []
    page = 1
    while True:
        params = {
            "StartTime": ">" + start_utc.strftime("%Y-%m-%dT%H:%M:%S"),
            "EndTime": "<" + end_utc.strftime("%Y-%m-%dT%H:%M:%S"),
            "sort_by": "StartTime",
            "order_by": "ASC",
            "page_size": 1000,
            "page": page,
        }
        data = http_get_json(f"{SEMO_API}/dynamic/{report}?{_q(params)}")
        items = data.get("items", [])
        rows.extend(items)
        if len(items) < 1000:
            return rows
        page += 1


def imbalance_prices(start_day: date, end_day: date) -> dict[str, dict]:
    """Half-hourly imbalance settlement prices keyed by period start (ISO, UTC).

    Each value is {"price": float, "niv": float, "trade_date": "YYYY-MM-DD"}.
    BM-026 StartTime is UTC and marks the start of each 30 minute period.
    """
    start = datetime.combine(start_day - timedelta(days=1), datetime.min.time(), UTC) + timedelta(hours=20)
    end = datetime.combine(end_day, datetime.min.time(), UTC) + timedelta(hours=23, minutes=59)
    out: dict[str, dict] = {}
    for row in semo_dynamic("BM-026", start, end):
        price = row.get("ImbalanceSettlementPrice")
        if price is None:
            continue
        t = parse_iso(row["StartTime"])
        out[iso(t)] = {
            "price": float(price),
            "niv": None if row.get("NetImbalanceVolume") is None else float(row["NetImbalanceVolume"]),
            "trade_date": row.get("TradeDate"),
        }
    return out


def list_static_reports(dpug_id: str, date_from: date) -> list[dict]:
    """All static report entries of one type with Date on or after date_from."""
    out: list[dict] = []
    page = 1
    while True:
        params = {
            "DPuG_ID": dpug_id,
            "Date": ">" + (date_from - timedelta(days=1)).isoformat(),
            "sort_by": "Date",
            "order_by": "ASC",
            "page_size": 500,
            "page": page,
        }
        data = http_get_json(f"{SEMO_API}/documents/static-reports?{_q(params)}")
        items = data.get("items", [])
        out.extend(items)
        if len(items) < 500:
            return out
        page += 1


def market_result_files(date_from: date) -> dict[str, dict[str, str]]:
    """Map delivery day -> {"DA": resource, "IDA1": resource} for EA-001 files.

    For the day-ahead and IDA1 auctions the entry's Date is the delivery day.
    If a file was republished we keep the newest one.
    """
    best: dict[tuple[str, str], tuple[str, str]] = {}
    for it in list_static_reports("EA-001", date_from):
        name = it.get("ResourceName", "")
        if name.startswith("MarketResult_SEM-DA_"):
            kind = "DA"
        elif name.startswith("MarketResult_SEM-IDA1_"):
            kind = "IDA1"
        else:
            continue
        day = (it.get("Date") or "")[:10]
        key = (day, kind)
        stamp = it.get("PublishTime") or ""
        if key not in best or stamp > best[key][0]:
            best[key] = (stamp, name)
    out: dict[str, dict[str, str]] = {}
    for (day, kind), (_, name) in best.items():
        out.setdefault(day, {})[kind] = name
    return out


def _num(s: str) -> float | None:
    s = s.strip()
    if not s:
        return None
    return float(s.replace(",", "."))


def market_result_prices(resource: str) -> dict[str, float]:
    """Half-hourly euro index prices from a SEMOpx market result CSV.

    The file lists NI then ROI markets. Prices are identical across the single
    market, so we take the first euro index price block and stop reading.
    """
    lines = http_iter_lines(f"{SEMO_DOCS}/{resource}")
    in_market = False
    want_times = False
    times: list[str] | None = None
    for line in lines:
        if line.startswith("Market;"):
            in_market = True
            continue
        if in_market and line.startswith("Index prices;") and line.endswith(";EUR"):
            want_times = True
            continue
        if want_times and times is None:
            times = [t for t in line.split(";") if t]
            continue
        if want_times and times is not None:
            values = line.split(";")
            out: dict[str, float] = {}
            for t, v in zip(times, values):
                p = _num(v)
                if p is not None:
                    out[iso(parse_iso(t))] = p
            return out
    raise FetchError(f"No euro index prices found in {resource}")


def dam_hourly_reference(day: date) -> dict[str, float]:
    """Day-ahead hourly reference prices (EA-025), spread onto half-hours.

    Published around noon the day before delivery, so it covers today and,
    from midday, tomorrow. Keys are half-hour period starts (ISO, UTC).
    """
    name = f"DAM_60MinHarmonisedReferencePrice_{day.strftime('%Y%m%d')}.xml"
    text = http_get_text(f"{SEMO_DOCS}/{name}")
    try:
        root = ET.fromstring(text)
    except ET.ParseError as e:
        # A file that is not out yet comes back as HTTP 200 with a short JSON
        # body such as {"errorMessage":"","code":0}, not as a 404.
        raise FetchError(f"{name} is not published yet: {text[:80]!r}") from e

    def local(el) -> str:
        return el.tag.rsplit("}", 1)[-1]

    def child(el, tag):
        return next((c for c in el if local(c) == tag), None)

    out: dict[str, float] = {}
    for period in (el for el in root.iter() if local(el) == "Period"):
        start = parse_iso(child(period, "TimeInterval").get("v").split("/")[0])
        step = 60 if child(period, "Resolution").get("v") == "PT60M" else 30
        intervals = [c for c in period if local(c) == "Interval"]
        for i, node in enumerate(intervals):
            price_node = child(node, "MarketPriceRoundedAmount")
            if price_node is None:
                continue
            price = float(price_node.get("v"))
            t = start + timedelta(minutes=step * i)
            out[iso(t)] = price
            if step == 60:
                out[iso(t + timedelta(minutes=30))] = price
    if not out:
        raise FetchError(f"No prices in {name}")
    return out


# ------------------------------------------------- EirGrid Smart Grid Dashboard


def _sgd_time(local: datetime) -> str:
    return local.strftime("%d-%b-%Y+%H:%M")


def smart_grid(area: str, region: str, local_from: datetime, local_to: datetime) -> list[tuple[str, str, float]]:
    """Rows (period start ISO UTC, field name, value) from the dashboard feed.

    The feed speaks Irish local time and returns 15 minute values.
    """
    url = f"{SGD_API}?area={area}&region={region}&datefrom={_sgd_time(local_from)}&dateto={_sgd_time(local_to)}"
    data = http_get_json(url, retries=5)
    if data.get("Status") != "Success":
        raise FetchError(f"Dashboard said {data.get('Status')} for {area}")
    rows = []
    for r in data.get("Rows", []):
        if r.get("Value") is None:
            continue
        local = datetime.strptime(r["EffectiveTime"], "%d-%b-%Y %H:%M:%S")
        rows.append((iso(from_irish(local)), r.get("FieldName", ""), float(r["Value"])))
    return rows
