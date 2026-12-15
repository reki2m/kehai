#!/usr/bin/env python3
"""
Resume USDJPY M1 from the last bar in duka_desk5 through --end (UTC).
Only fetches missing hours; merges into monthly JSON; clears hf_cache.
"""
from __future__ import annotations

import json
import lzma
import struct
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from pathlib import Path

OUT = Path(__file__).parent / "data" / "duka_desk5"
CACHE = Path(__file__).parent / "data" / "hf_cache"
MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
UA = {"User-Agent": "Mozilla/5.0 (compatible; kehai-research/1.0)"}
DIV = 1000
WORKERS = 5


def month_path(y: int, m: int) -> Path:
    return OUT / f"USDJPY_m1_{y}{MON[m - 1]}.json"


def load_rows(path: Path) -> list[dict]:
    if not path.exists():
        return []
    j = json.loads(path.read_text())
    return j if isinstance(j, list) else j.get("candles", [])


def save_month(y: int, m: int, by_t: dict[int, dict]) -> None:
    rows = []
    for k in sorted(by_t):
        dt = datetime.fromtimestamp(k, tz=timezone.utc)
        if dt.year == y and dt.month == m:
            rows.append(by_t[k])
    month_path(y, m).write_text(json.dumps(rows))
    print(f"  wrote {month_path(y, m).name} n={len(rows)}", flush=True)


def hour_url(dt: datetime) -> str:
    return (
        f"https://datafeed.dukascopy.com/datafeed/USDJPY/"
        f"{dt.year}/{dt.month - 1:02d}/{dt.day:02d}/{dt.hour:02d}h_ticks.bi5"
    )


def fetch_hour(dt: datetime) -> list[tuple[float, float]]:
    url = hour_url(dt)
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read()
            if not raw:
                return []
            data = lzma.decompress(raw)
            base_ms = int(dt.timestamp() * 1000)
            out = []
            for i in range(0, len(data) // 20):
                ms, ask, bid, _a, _b = struct.unpack(">IIIff", data[i * 20 : (i + 1) * 20])
                out.append(((base_ms + ms) / 1000.0, bid / DIV))
            return out
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return []
            time.sleep(2.5 * (attempt + 1))
        except Exception:
            time.sleep(2.0 * (attempt + 1))
    return []


def ticks_to_m1(ticks: list[tuple[float, float]]) -> dict[int, dict]:
    buckets: dict[int, list[float]] = {}
    for ts, bid in ticks:
        m = int(ts // 60) * 60
        buckets.setdefault(m, []).append(bid)
    out = {}
    for m, bids in buckets.items():
        out[m] = {
            "time": m,
            "open": bids[0],
            "high": max(bids),
            "low": min(bids),
            "close": bids[-1],
            "volume": len(bids),
        }
    return out


def hour_list(start: datetime, end: datetime) -> list[datetime]:
    cur = start.replace(minute=0, second=0, microsecond=0)
    out = []
    while cur < end:
        if not (cur.weekday() == 5 or (cur.weekday() == 6 and cur.hour < 21)):
            out.append(cur)
        cur += timedelta(hours=1)
    return out


def main():
    end = datetime(2026, 12, 15, 10, 0, tzinfo=timezone.utc)
    partial = OUT / "USDJPY_m1_2026nov.json.partial"
    if partial.exists() and not month_path(2026, 11).exists():
        partial.rename(month_path(2026, 11))
        print("restored nov partial", flush=True)

    by: dict[int, dict] = {}
    for m in (10, 11, 12):
        for r in load_rows(month_path(2026, m)):
            by[int(r["time"])] = r
    if not by:
        raise SystemExit("no existing USDJPY bars to resume from")
    last = max(by)
    start = datetime.fromtimestamp(last, tz=timezone.utc) + timedelta(hours=1)
    start = start.replace(minute=0, second=0, microsecond=0)
    if start >= end:
        print("already up to date", flush=True)
        return
    print(
        f"resume {start.isoformat()} → {end.isoformat()} "
        f"(last {datetime.fromtimestamp(last, tz=timezone.utc)})",
        flush=True,
    )
    hours = hour_list(start, end)
    print(f"hours to fetch: {len(hours)}", flush=True)

    done = 0
    t0 = time.time()
    i = 0
    while i < len(hours):
        day = hours[i].date()
        batch = []
        while i < len(hours) and hours[i].date() == day:
            batch.append(hours[i])
            i += 1
        day_ticks: list[tuple[float, float]] = []
        with ThreadPoolExecutor(max_workers=WORKERS) as ex:
            futs = [ex.submit(fetch_hour, h) for h in batch]
            for fut in as_completed(futs):
                day_ticks.extend(fut.result())
                done += 1
        by.update(ticks_to_m1(day_ticks))
        print(
            f"  {day} hours={len(batch)} new_ticks={len(day_ticks)} "
            f"{done}/{len(hours)} {time.time() - t0:.0f}s",
            flush=True,
        )
        for m in (11, 12):
            save_month(2026, m, by)
        time.sleep(0.35)

    for m in (11, 12):
        save_month(2026, m, by)
    cache = CACHE / "USDJPY.npz"
    if cache.exists():
        cache.unlink()
        print("cleared", cache, flush=True)
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
