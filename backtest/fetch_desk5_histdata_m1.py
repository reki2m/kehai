#!/usr/bin/env python3
"""
Bulk desk-5 M1 via HistData.com ASCII zips (year files for past years, months for current).

Used to unblock 2022–2025 verification while Dukascopy hourly bi5 is throttled.
Writes the same paths as fetch_desk5_full_m1.py under backtest/data/duka_desk5/
so verify_desk5_full_duka.ts can run. Dukascopy resume can overwrite later.
"""
from __future__ import annotations

import argparse
import calendar
import io
import json
import re
import time
import zipfile
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup

ROOT = Path(__file__).parent
OUT = ROOT / "data" / "duka_desk5"
PAIRS = ["USDJPY", "EURJPY", "EURUSD", "AUDJPY", "GBPJPY"]
MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
ET = ZoneInfo("America/New_York")
UTC = ZoneInfo("UTC")
MIN_BARS_OK = 8_000
UA = {"User-Agent": "Mozilla/5.0 (compatible; kehai-research/1.0)"}


def out_path(sym: str, year: int, month: int) -> Path:
    return OUT / f"{sym}_m1_{year}{MON[month - 1]}.json"


def load_n(path: Path) -> int:
    if not path.exists():
        return 0
    j = json.loads(path.read_text())
    rows = j if isinstance(j, list) else j.get("candles", [])
    return len(rows)


def parse_csv_lines(text: str) -> dict[tuple[int, int], list[dict]]:
    """Return {(year, month): [candles...]} with UTC unix seconds."""
    by_month: dict[tuple[int, int], list[dict]] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("Date"):
            continue
        # 20220102 170000;o;h;l;c;v
        parts = line.replace(",", ";").split(";")
        if len(parts) < 5:
            continue
        stamp = parts[0].strip()
        m = re.match(r"^(\d{4})(\d{2})(\d{2})\s+(\d{2})(\d{2})(\d{2})$", stamp)
        if not m:
            continue
        y, mo, d, hh, mm, ss = map(int, m.groups())
        try:
            o, h, l, c = (float(parts[i]) for i in range(1, 5))
            vol = int(float(parts[5])) if len(parts) > 5 and parts[5] != "" else 0
        except ValueError:
            continue
        local = datetime(y, mo, d, hh, mm, ss, tzinfo=ET)
        ts = int(local.astimezone(UTC).timestamp())
        row = {"time": ts, "open": o, "high": h, "low": l, "close": c, "volume": vol}
        by_month.setdefault((y, mo), []).append(row)
    for rows in by_month.values():
        rows.sort(key=lambda r: r["time"])
    return by_month


def download_zip(client: httpx.Client, pair: str, year: int, month: int | None) -> bytes:
    pair_l = pair.lower()
    if month is None:
        referer = (
            "https://www.histdata.com/download-free-forex-historical-data/"
            f"?/ascii/1-minute-bar-quotes/{pair_l}/{year}"
        )
        datemonth = str(year)
    else:
        referer = (
            "https://www.histdata.com/download-free-forex-historical-data/"
            f"?/ascii/1-minute-bar-quotes/{pair_l}/{year}/{month}"
        )
        datemonth = f"{year}{month:02d}"

    r1 = client.get(referer)
    r1.raise_for_status()
    soup = BeautifulSoup(r1.content, "html.parser")
    tk_el = soup.find("input", {"id": "tk"})
    if tk_el is None or not tk_el.get("value"):
        raise RuntimeError(f"no token for {pair} {datemonth}")
    data = {
        "tk": tk_el["value"],
        "date": str(year),
        "datemonth": datemonth,
        "platform": "ASCII",
        "timeframe": "M1",
        "fxpair": pair.upper(),
    }
    r2 = client.post(
        "https://www.histdata.com/get.php",
        data=data,
        headers={"Referer": referer},
    )
    r2.raise_for_status()
    if r2.content[:2] != b"PK":
        raise RuntimeError(f"not a zip for {pair} {datemonth} ({len(r2.content)} bytes)")
    return r2.content


def csv_from_zip(blob: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        names = [n for n in z.namelist() if n.lower().endswith(".csv")]
        if not names:
            raise RuntimeError(f"no csv in zip: {z.namelist()}")
        return z.read(names[0]).decode("utf-8", "replace")


def write_months(sym: str, by_month: dict[tuple[int, int], list[dict]], force: bool) -> int:
    wrote = 0
    for (y, mo), rows in sorted(by_month.items()):
        dest = out_path(sym, y, mo)
        if not force and load_n(dest) >= MIN_BARS_OK:
            print(f"  skip {dest.name} (have {load_n(dest)})", flush=True)
            continue
        dest.write_text(json.dumps(rows))
        print(f"  wrote {dest.name} M1={len(rows)}", flush=True)
        wrote += 1
    return wrote


def need_year(sym: str, year: int) -> bool:
    for mo in range(1, 13):
        if load_n(out_path(sym, year, mo)) < MIN_BARS_OK:
            return True
    return False


def need_month(sym: str, year: int, month: int) -> bool:
    return load_n(out_path(sym, year, month)) < MIN_BARS_OK


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--start-year", type=int, default=2022)
    ap.add_argument("--end-year", type=int, default=2026)
    ap.add_argument("--pairs", default=",".join(PAIRS))
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    symbols = [s.strip().upper() for s in args.pairs.split(",") if s.strip()]
    OUT.mkdir(parents=True, exist_ok=True)

    now = datetime.now(tz=UTC)
    with httpx.Client(timeout=120.0, follow_redirects=True, headers=UA) as client:
        for sym in symbols:
            print(f"\n=== {sym} HistData M1 ===", flush=True)
            for year in range(args.start_year, args.end_year + 1):
                # Past full years: one zip. Current / partial years: monthly.
                if year < now.year:
                    if not args.force and not need_year(sym, year):
                        print(f"  skip {year} (months complete)", flush=True)
                        continue
                    print(f"  download {sym} {year} (year zip)…", flush=True)
                    try:
                        blob = download_zip(client, sym, year, None)
                        text = csv_from_zip(blob)
                        by_m = parse_csv_lines(text)
                        write_months(sym, by_m, args.force)
                    except Exception as e:
                        print(f"  FAIL {sym} {year}: {e}", flush=True)
                    time.sleep(0.6)
                else:
                    last_m = now.month if year == now.year else 12
                    for mo in range(1, last_m + 1):
                        if not args.force and not need_month(sym, year, mo):
                            print(
                                f"  skip {year}{MON[mo - 1]} (have {load_n(out_path(sym, year, mo))})",
                                flush=True,
                            )
                            continue
                        print(f"  download {sym} {year}-{mo:02d}…", flush=True)
                        try:
                            blob = download_zip(client, sym, year, mo)
                            text = csv_from_zip(blob)
                            by_m = parse_csv_lines(text)
                            write_months(sym, by_m, args.force)
                        except Exception as e:
                            print(f"  FAIL {sym} {year}-{mo:02d}: {e}", flush=True)
                        time.sleep(0.5)

    meta = {
        "at": datetime.now(tz=UTC).isoformat(),
        "source": "https://www.histdata.com/ (ASCII M1; EST/EDT→UTC)",
        "note": "Bulk fill while Dukascopy bi5 is throttled; Duka may overwrite.",
        "pairs": symbols,
        "years": list(range(args.start_year, args.end_year + 1)),
    }
    (OUT / "manifest_histdata.json").write_text(json.dumps(meta, indent=2))
    print("\nDONE_HISTDATA", flush=True)


if __name__ == "__main__":
    main()
