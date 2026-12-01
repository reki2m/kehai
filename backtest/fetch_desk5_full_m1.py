#!/usr/bin/env python3
"""
Download desk-5 FX M1 from Dukascopy official datafeed (hourly bi5 ticks → M1).

Source: https://datafeed.dukascopy.com/datafeed/{SYM}/{YYYY}/{MM-1}/{DD}/{HH}h_ticks.bi5

Default range: 2022-01-01 → 2026-12-01 (covers 2022/23/24/25 + 2026 YTD).
Writes: backtest/data/duka_desk5/{SYM}_m1_{YYYY}{mon}.json
Resume-safe (skips months that already look complete).
"""
from __future__ import annotations

import argparse
import json
import lzma
import struct
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

ROOT = Path(__file__).parent
OUT = ROOT / "data" / "duka_desk5"
LEGACY_USD = ROOT / "data"
LEGACY_DESK4 = ROOT / "data" / "duka_desk4"
UA = {"User-Agent": "Mozilla/5.0 (compatible; kehai-research/1.0)"}

PAIRS = {
    "USDJPY": 1000,
    "EURJPY": 1000,
    "EURUSD": 100000,
    "AUDJPY": 1000,
    "GBPJPY": 1000,
}

MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
# Dukascopy throttles hard above ~6 concurrent keep-alive clients.
WORKERS = 6
MIN_BARS_OK = 8_000


def hour_url(sym: str, dt: datetime) -> str:
    return (
        f"https://datafeed.dukascopy.com/datafeed/{sym}/"
        f"{dt.year}/{dt.month - 1:02d}/{dt.day:02d}/{dt.hour:02d}h_ticks.bi5"
    )


def parse_ticks(raw: bytes, base_ms: int, div: int):
    if not raw:
        return []
    data = lzma.decompress(raw)
    out = []
    for i in range(0, len(data) // 20):
        ms, ask, bid, _a, _b = struct.unpack(">IIIff", data[i * 20 : (i + 1) * 20])
        out.append(((base_ms + ms) / 1000.0, bid / div, ask / div))
    return out


def fetch_hour(client: httpx.Client, sym: str, dt: datetime, div: int, retries: int = 5):
    url = hour_url(sym, dt)
    base_ms = int(dt.replace(tzinfo=timezone.utc).timestamp() * 1000)
    for attempt in range(retries):
        try:
            r = client.get(url)
            if r.status_code == 404:
                return []
            if r.status_code == 503 or r.status_code == 429:
                time.sleep(1.5 * (attempt + 1))
                continue
            r.raise_for_status()
            return parse_ticks(r.content, base_ms, div)
        except Exception:
            time.sleep(0.6 * (attempt + 1))
    return []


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


def month_windows(start: datetime, end: datetime):
    cur = datetime(start.year, start.month, 1, tzinfo=timezone.utc)
    while cur < end:
        if cur.month == 12:
            nxt = datetime(cur.year + 1, 1, 1, tzinfo=timezone.utc)
        else:
            nxt = datetime(cur.year, cur.month + 1, 1, tzinfo=timezone.utc)
        yield cur, min(nxt, end), f"{cur.year}{MON[cur.month - 1]}"
        cur = nxt


def legacy_path(sym: str, label: str) -> Path | None:
    if sym == "USDJPY":
        p = LEGACY_USD / f"usdjpy_m1_dukascopy_{label}.json"
        if p.exists():
            return p
    p = LEGACY_DESK4 / f"{sym}_m1_{label}.json"
    if p.exists():
        return p
    return None


def load_json(path: Path):
    j = json.loads(path.read_text())
    return j if isinstance(j, list) else j.get("candles", [])


def out_path(sym: str, label: str) -> Path:
    return OUT / f"{sym}_m1_{label}.json"


def ensure_month(
    client: httpx.Client, sym: str, div: int, a: datetime, b: datetime, label: str
) -> int:
    dest = out_path(sym, label)
    if dest.exists():
        n = len(load_json(dest))
        if n >= MIN_BARS_OK:
            print(f"  skip {sym} {label} (have {n})", flush=True)
            return n

    leg = legacy_path(sym, label)
    if leg and leg.exists():
        rows = load_json(leg)
        if len(rows) >= MIN_BARS_OK:
            dest.write_text(json.dumps(rows))
            print(f"  copy {sym} {label} from {leg.name} n={len(rows)}", flush=True)
            return len(rows)

    hours = hour_list(a, b)
    print(f"  fetch {sym} {label} hours={len(hours)}…", flush=True)
    t0 = time.time()
    ticks = []
    fails = 0
    with ThreadPoolExecutor(max_workers=WORKERS) as ex:
        futs = {ex.submit(fetch_hour, client, sym, h, div): h for h in hours}
        done = 0
        for fut in as_completed(futs):
            t = fut.result()
            if t:
                ticks.extend(t)
            else:
                fails += 1
            done += 1
            if done % 100 == 0 or done == len(hours):
                rate = done / max(time.time() - t0, 1e-6)
                print(
                    f"    {sym} {label} {done}/{len(hours)} "
                    f"ticks={len(ticks)} rate={rate:.1f}/s",
                    flush=True,
                )
    ticks.sort(key=lambda x: x[0])
    m1 = ticks_to_m1(ticks)
    dest.write_text(json.dumps(m1))
    print(
        f"  wrote {dest.name} M1={len(m1)} emptyHours~{fails} "
        f"sec={time.time() - t0:.0f}",
        flush=True,
    )
    time.sleep(0.4)
    return len(m1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default="2022-01-01", help="UTC start YYYY-MM-DD")
    ap.add_argument("--end", default="2026-12-01", help="UTC end YYYY-MM-DD (exclusive)")
    ap.add_argument(
        "--pairs",
        default="USDJPY,EURJPY,EURUSD,AUDJPY,GBPJPY",
        help="Comma-separated Dukascopy symbols",
    )
    args = ap.parse_args()
    start = datetime.fromisoformat(args.start).replace(tzinfo=timezone.utc)
    end = datetime.fromisoformat(args.end).replace(tzinfo=timezone.utc)
    symbols = [s.strip().upper() for s in args.pairs.split(",") if s.strip()]

    OUT.mkdir(parents=True, exist_ok=True)
    summary: dict = {}
    limits = httpx.Limits(max_connections=WORKERS + 2, max_keepalive_connections=WORKERS)
    timeout = httpx.Timeout(30.0, connect=15.0)
    with httpx.Client(headers=UA, timeout=timeout, limits=limits, http2=False) as client:
        for sym in symbols:
            div = PAIRS[sym]
            print(f"\n=== {sym} {start.date()}→{end.date()} ===", flush=True)
            summary[sym] = {}
            for a, b, label in month_windows(start, end):
                n = ensure_month(client, sym, div, a, b, label)
                summary[sym][label] = n

    meta = {
        "at": datetime.now(timezone.utc).isoformat(),
        "source": "https://datafeed.dukascopy.com/datafeed/",
        "range": f"{start.date()} → {end.date()}",
        "pairs": summary,
    }
    (OUT / "manifest.json").write_text(json.dumps(meta, indent=2))
    print("\nDONE", flush=True)
    print(json.dumps({k: len(v) for k, v in summary.items()}, indent=2), flush=True)


if __name__ == "__main__":
    main()
