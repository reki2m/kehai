#!/usr/bin/env python3
"""Fetch Dukascopy M1 for EURJPY / EURUSD / AUDJPY covering Aug–Oct 2026."""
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

OUT = Path(__file__).parent / "data" / "duka_desk4"
UA = {"User-Agent": "Mozilla/5.0 (compatible; kehai-research/1.0)"}

# point divisor for Dukascopy bi5
PAIRS = {
    "EURUSD": 100000,
    "EURJPY": 1000,
    "AUDJPY": 1000,
    "GBPJPY": 1000,
}

MONTHS = [
    ("2026aug", datetime(2026, 8, 1, tzinfo=timezone.utc), datetime(2026, 9, 1, tzinfo=timezone.utc)),
    ("2026sep", datetime(2026, 9, 1, tzinfo=timezone.utc), datetime(2026, 10, 1, tzinfo=timezone.utc)),
    ("2026oct", datetime(2026, 10, 1, tzinfo=timezone.utc), datetime(2026, 11, 1, tzinfo=timezone.utc)),
]


def hour_url(sym: str, dt: datetime) -> str:
    return (
        f"https://datafeed.dukascopy.com/datafeed/{sym}/"
        f"{dt.year}/{dt.month - 1:02d}/{dt.day:02d}/{dt.hour:02d}h_ticks.bi5"
    )


def fetch_hour(sym: str, dt: datetime, div: int, retries: int = 3):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(hour_url(sym, dt), headers=UA)
            with urllib.request.urlopen(req, timeout=40) as r:
                raw = r.read()
            if not raw:
                return []
            data = lzma.decompress(raw)
            base_ms = int(dt.replace(tzinfo=timezone.utc).timestamp() * 1000)
            out = []
            for i in range(0, len(data) // 20):
                ms, ask, bid, _a, _b = struct.unpack(
                    ">IIIff", data[i * 20 : (i + 1) * 20]
                )
                out.append(((base_ms + ms) / 1000.0, bid / div, ask / div))
            return out
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return []
            time.sleep(0.5 * (attempt + 1))
        except Exception:
            time.sleep(0.5 * (attempt + 1))
    return None


def hour_list(start: datetime, end: datetime):
    cur = start.replace(minute=0, second=0, microsecond=0, tzinfo=timezone.utc)
    hours = []
    while cur < end:
        if not (cur.weekday() == 5 or (cur.weekday() == 6 and cur.hour < 21)):
            hours.append(cur)
        cur += timedelta(hours=1)
    return hours


def ticks_to_m1(ticks):
    buckets: dict[int, list] = {}
    for ts, bid, _ask in ticks:
        m = int(ts // 60) * 60
        buckets.setdefault(m, []).append(bid)
    rows = []
    for m in sorted(buckets):
        bids = buckets[m]
        rows.append(
            {
                "time": m,
                "open": bids[0],
                "high": max(bids),
                "low": min(bids),
                "close": bids[-1],
                "volume": len(bids),
            }
        )
    return rows


def download(sym: str, div: int, start: datetime, end: datetime, label: str):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{sym}_m1_{label}.json"
    if path.exists() and path.stat().st_size > 100_000:
        print(f"skip {path.name}", flush=True)
        return path
    hours = hour_list(start, end)
    print(f"{sym} {label}: {len(hours)} hours…", flush=True)
    ticks = []
    fails = 0
    done = 0
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=14) as ex:
        futs = [ex.submit(fetch_hour, sym, h, div) for h in hours]
        for fut in as_completed(futs):
            t = fut.result()
            done += 1
            if t is None:
                fails += 1
            elif t:
                ticks.extend(t)
            if done % 250 == 0 or done == len(hours):
                print(
                    f"  {sym} {label} {done}/{len(hours)} ticks={len(ticks)} "
                    f"fails={fails} {time.time() - t0:.0f}s",
                    flush=True,
                )
    ticks.sort(key=lambda x: x[0])
    m1 = ticks_to_m1(ticks)
    path.write_text(json.dumps(m1))
    print(f"{sym} {label}: M1={len(m1)} fails={fails} → {path.name}", flush=True)
    return path


def main():
    for sym, div in PAIRS.items():
        for label, start, end in MONTHS:
            download(sym, div, start, end, label)
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
