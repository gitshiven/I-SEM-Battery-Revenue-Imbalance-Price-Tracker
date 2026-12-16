"""Collect market data, compute the battery revenue index and write JSON.

Usage:
    python -m collector.run --out data            # normal half-hourly run
    python -m collector.run --out data --backfill 45

Outputs, all inside --out:
    latest.json         what is happening right now, plus tomorrow's prices
    index.json          the daily battery revenue index, one row per day
    prices/<date>.json  half-hourly prices and battery schedules for one day
    note.json           the morning note written by Claude
"""

from __future__ import annotations

import argparse
import json
import statistics
import sys
import time
from datetime import date, datetime, timedelta
from pathlib import Path

from . import sources
from .battery import Battery, optimise
from .note import write_note
from .timeutil import half_hours, iso, now_utc, to_irish, trade_date_of

MARKETS = ("dam", "ida1", "imbalance")
MARKET_NAMES = {"dam": "Day-ahead auction", "ida1": "Intraday auction 1", "imbalance": "Imbalance market"}


def log(msg: str) -> None:
    print(msg, flush=True)


def read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp.replace(path)


def r2(x):
    return None if x is None else round(x, 2)


def series_stats(periods: list[str], values: list[float | None]) -> dict | None:
    pts = [(t, v) for t, v in zip(periods, values) if v is not None]
    if not pts:
        return None
    lo = min(pts, key=lambda p: p[1])
    hi = max(pts, key=lambda p: p[1])
    return {
        "mean": r2(statistics.fmean(v for _, v in pts)),
        "min": r2(lo[1]),
        "min_at": lo[0],
        "max": r2(hi[1]),
        "max_at": hi[0],
        "count": len(pts),
    }


def coverage(values: list | None) -> float:
    if not values:
        return 0.0
    return sum(v is not None for v in values) / len(values)


def build_day(d: date, dam: dict | None, dam_res: str | None, ida1: dict | None, imb: dict, battery: Battery, live: bool) -> tuple[dict, dict]:
    periods = [iso(t) for t in half_hours(d)]
    dam_v = [dam.get(t) if dam else None for t in periods]
    ida1_v = [ida1.get(t) if ida1 else None for t in periods]
    imb_v = [imb[t]["price"] if t in imb else None for t in periods]
    niv_v = [imb[t]["niv"] if t in imb else None for t in periods]

    results: dict[str, dict | None] = {}
    schedules: dict[str, list | None] = {}
    for key, values in (("dam", dam_v), ("ida1", ida1_v), ("imbalance", imb_v)):
        # Gaps are left idle. Live, any imbalance data at all is worth showing.
        need = 0.05 if live and key == "imbalance" else 0.75
        if coverage(values) < need:
            results[key], schedules[key] = None, None
            continue
        res = optimise(values, battery)
        per_mw = res["revenue"] / battery.power_mw
        results[key] = {"revenue": r2(per_mw), "cycles": round(res["cycles"], 2)}
        schedules[key] = res["schedule"]

    full = (
        dam_res == "30min"
        and coverage(dam_v) >= 0.99
        and coverage(ida1_v) >= 0.99
        and coverage(imb_v) >= 0.99
    )
    # Data that is still missing after three days is not coming. Settle the
    # day as it is, flagged, rather than asking SEMO again every half hour.
    settled = (trade_date_of(now_utc()) - d).days >= 3
    complete = not live and (full or settled)
    gaps = not full and not live
    best = max((k for k in MARKETS if results.get(k)), key=lambda k: results[k]["revenue"], default=None)

    stats = {
        "dam": series_stats(periods, dam_v),
        "ida1": series_stats(periods, ida1_v),
        "imbalance": series_stats(periods, imb_v),
    }
    entry = {
        "date": d.isoformat(),
        "complete": complete,
        "live": live,
        "gaps": gaps,
        "dam": results["dam"]["revenue"] if results["dam"] else None,
        "ida1": results["ida1"]["revenue"] if results["ida1"] else None,
        "imbalance": results["imbalance"]["revenue"] if results["imbalance"] else None,
        "cycles": {k: (results[k]["cycles"] if results[k] else None) for k in MARKETS},
        "best": best,
        "stats": {
            "dam_mean": stats["dam"]["mean"] if stats["dam"] else None,
            "dam_min": stats["dam"]["min"] if stats["dam"] else None,
            "dam_max": stats["dam"]["max"] if stats["dam"] else None,
            "imb_mean": stats["imbalance"]["mean"] if stats["imbalance"] else None,
            "imb_min": stats["imbalance"]["min"] if stats["imbalance"] else None,
            "imb_max": stats["imbalance"]["max"] if stats["imbalance"] else None,
        },
    }
    day = {
        "date": d.isoformat(),
        "complete": complete,
        "live": live,
        "periods": periods,
        "dam": dam_v,
        "dam_resolution": dam_res,
        "ida1": ida1_v,
        "imbalance": imb_v,
        "niv": niv_v,
        "schedule": schedules,
        "index": results,
        "stats": stats,
    }
    return entry, day


def fetch_dam(d: date, files: dict) -> tuple[dict | None, str | None]:
    name = files.get(d.isoformat(), {}).get("DA")
    if name:
        try:
            return sources.market_result_prices(name), "30min"
        except sources.FetchError as e:
            log(f"  day-ahead file for {d} failed: {e}")
    try:
        return sources.dam_hourly_reference(d), "60min"
    except sources.FetchError as e:
        log(f"  hourly day-ahead for {d} failed: {e}")
    return None, None


def fetch_ida1(d: date, files: dict) -> dict | None:
    name = files.get(d.isoformat(), {}).get("IDA1")
    if not name:
        return None
    try:
        return sources.market_result_prices(name)
    except sources.FetchError as e:
        log(f"  IDA1 file for {d} failed: {e}")
        return None


def fetch_grid(now) -> dict | None:
    """Wind and demand from EirGrid's dashboard for the last twelve hours."""
    # The feed builds its rows from the start time we give it, so align to
    # the quarter hour or every value comes back empty.
    local_now = to_irish(now).replace(second=0, microsecond=0)
    local_now -= timedelta(minutes=local_now.minute % 15)
    start = local_now - timedelta(hours=12)
    series: dict[str, dict[str, float]] = {}
    for area, field in (("windactual", "wind"), ("demandactual", "demand")):
        try:
            rows = sources.smart_grid(area, "ALL", start, local_now)
        except sources.FetchError as e:
            log(f"  grid {area} unavailable: {e}")
            continue
        series[field] = {t: v for t, _, v in rows}
        time.sleep(1.5)
    if not series:
        return None
    times = sorted(set().union(*[s.keys() for s in series.values()]))
    points = []
    for t in times:
        w = series.get("wind", {}).get(t)
        dmd = series.get("demand", {}).get(t)
        points.append({"t": t, "wind": w, "demand": dmd})
    latest = next((p for p in reversed(points) if p["wind"] is not None and p["demand"] is not None), None)
    if latest is None:
        latest = points[-1] if points else None
    share = None
    if latest and latest["wind"] is not None and latest["demand"]:
        share = round(100 * latest["wind"] / latest["demand"], 1)
    return {"latest": latest, "wind_share": share, "series": points[-48:]}


def note_facts(entry: dict, day: dict, history: list[dict], latest: dict) -> dict:
    def local_time(t):
        return to_irish(datetime.fromisoformat(t.replace("Z", "+00:00"))).strftime("%H:%M") if t else None

    s = day["stats"]
    week = [e for e in history if e.get("complete") and e["date"] < entry["date"]][-7:]
    avg = lambda k: r2(statistics.fmean(e[k] for e in week if e.get(k) is not None)) if any(e.get(k) is not None for e in week) else None
    swings = []
    for t, dp, ip in zip(day["periods"], day["dam"], day["imbalance"]):
        if dp is not None and ip is not None:
            swings.append((abs(ip - dp), t, dp, ip))
    swings.sort(reverse=True)
    facts = {
        "trading_day": entry["date"],
        "battery_revenue_eur_per_mw": {MARKET_NAMES[k]: entry.get(k) for k in MARKETS},
        "best_market": MARKET_NAMES.get(entry.get("best") or "", None),
        "previous_7_day_average_eur_per_mw": {MARKET_NAMES[k]: avg(k) for k in MARKETS},
        "day_ahead_price": s["dam"] and {
            "average": s["dam"]["mean"],
            "lowest": s["dam"]["min"], "lowest_at": local_time(s["dam"]["min_at"]),
            "highest": s["dam"]["max"], "highest_at": local_time(s["dam"]["max_at"]),
        },
        "imbalance_price": s["imbalance"] and {
            "average": s["imbalance"]["mean"],
            "lowest": s["imbalance"]["min"], "lowest_at": local_time(s["imbalance"]["min_at"]),
            "highest": s["imbalance"]["max"], "highest_at": local_time(s["imbalance"]["max_at"]),
        },
        "largest_gap_between_imbalance_and_day_ahead": swings and {
            "at": local_time(swings[0][1]), "day_ahead": swings[0][2], "imbalance": swings[0][3],
        },
    }
    tomorrow = latest.get("tomorrow")
    if tomorrow:
        facts["next_day_ahead_prices"] = {"date": tomorrow["date"], "average": tomorrow["mean"], "highest": tomorrow["max"]}
    grid = latest.get("grid")
    if grid and grid.get("latest"):
        facts["right_now"] = {
            "wind_mw": grid["latest"].get("wind"),
            "demand_mw": grid["latest"].get("demand"),
            "wind_share_percent": grid.get("wind_share"),
        }
    return facts


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", default="data")
    ap.add_argument("--backfill", type=int, default=30, help="days of history to keep filled in")
    ap.add_argument("--no-note", action="store_true", help="skip the Claude note")
    ap.add_argument("--force-note", action="store_true", help="write a new note even if one exists for the day")
    args = ap.parse_args(argv)

    out = Path(args.out)
    battery = Battery()
    now = now_utc()
    today = trade_date_of(now)
    yesterday = today - timedelta(days=1)
    log(f"Run at {iso(now)}, trading day {today}")

    index = read_json(out / "index.json", {"days": []})
    days = {e["date"]: e for e in index.get("days", [])}

    # ---- completed days: fill anything missing or still provisional
    wanted = [today - timedelta(days=i) for i in range(args.backfill, 0, -1)]
    todo = [d for d in wanted if not days.get(d.isoformat(), {}).get("complete")]
    if todo:
        log(f"Completing {len(todo)} day(s): {todo[0]} to {todo[-1]}")
        files = sources.market_result_files(todo[0] - timedelta(days=1))
        imb = sources.imbalance_prices(todo[0], todo[-1])
        for d in todo:
            dam, dam_res = fetch_dam(d, files)
            ida1 = fetch_ida1(d, files)
            entry, day = build_day(d, dam, dam_res, ida1, imb, battery, live=False)
            days[entry["date"]] = entry
            write_json(out / "prices" / f"{d.isoformat()}.json", day)
            log(f"  {d}: dam={entry['dam']} ida1={entry['ida1']} imbalance={entry['imbalance']} complete={entry['complete']}")

    # ---- today, live
    log("Today so far")
    imb_today = sources.imbalance_prices(today, today)
    try:
        dam_today, dam_today_res = sources.dam_hourly_reference(today), "60min"
    except sources.FetchError as e:
        log(f"  no day-ahead prices for today yet: {e}")
        dam_today, dam_today_res = None, None
    entry_today, day_today = build_day(today, dam_today, dam_today_res, None, imb_today, battery, live=True)
    days[entry_today["date"]] = entry_today
    write_json(out / "prices" / f"{today.isoformat()}.json", day_today)

    tomorrow = None
    try:
        dam_tomorrow = sources.dam_hourly_reference(today + timedelta(days=1))
        periods = [iso(t) for t in half_hours(today + timedelta(days=1))]
        values = [dam_tomorrow.get(t) for t in periods]
        st = series_stats(periods, values)
        tomorrow = {"date": (today + timedelta(days=1)).isoformat(), "periods": periods, "dam": values, **(st or {})}
    except sources.FetchError:
        log("  tomorrow's day-ahead prices are not out yet")

    grid = fetch_grid(now)

    last_imb = None
    for t in sorted(imb_today):
        last_imb = {"period": t, **{k: imb_today[t][k] for k in ("price", "niv")}}
    dam_now = None
    if dam_today:
        current = max((t for t in day_today["periods"] if t <= iso(now)), default=None)
        if current:
            dam_now = {"period": current, "price": dam_today.get(current)}

    # Keep the index tidy and sorted, and drop days older than the window.
    keep_from = (today - timedelta(days=max(args.backfill, 30) + 335)).isoformat()
    index_days = sorted((e for e in days.values() if e["date"] >= keep_from), key=lambda e: e["date"])
    index = {
        "generated_at": iso(now),
        "battery": battery.describe(),
        "markets": MARKET_NAMES,
        "days": index_days,
    }
    write_json(out / "index.json", index)

    latest = {
        "generated_at": iso(now),
        "trade_date": today.isoformat(),
        "imbalance_now": last_imb,
        "dam_now": dam_now,
        "today": entry_today,
        "tomorrow": tomorrow,
        "grid": grid,
    }
    write_json(out / "latest.json", latest)

    # ---- the morning note, once per completed day
    if not args.no_note:
        note = read_json(out / "note.json", {})
        last_complete = next((e for e in reversed(index_days) if e.get("complete")), None)
        if last_complete and (args.force_note or note.get("date") != last_complete["date"]):
            day = read_json(out / "prices" / f"{last_complete['date']}.json", None)
            if day:
                facts = note_facts(last_complete, day, index_days, latest)
                written = write_note(facts)
                if written:
                    write_json(out / "note.json", {"date": last_complete["date"], "generated_at": iso(now), **written})
                    log(f"Note written for {last_complete['date']}")

    log("Done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
