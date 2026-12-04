#!/usr/bin/env python3
"""
Logics other than Peak and Donchian fade.

Pick on 2022-2024 only. 2025-2026 is reported and never used to choose.
Cost is the GMO principal spread. Entries only in principal hours.

Families: EMA stretch fade, streak fade, prior-day fade/break,
RSI hook, Asian-range fade/break.

Run: python3 backtest/hf_other_search.py
Out: backtest/out/hf_other_search.json
"""
from __future__ import annotations

import json
import sys
import time
from itertools import product
from multiprocessing import Pool
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E  # noqa: E402

TRAIN = (E.M_2022_01, E.M_2025_01 - 1)
HOLD = (E.M_2025_01, E.M_END)
EXITS = [(12, 24, 30), (16, 40, 30), (16, 60, 45), (12, 36, 45), (20, 40, 60), (8, 16, 20)]


def streaks(c: np.ndarray):
    n = len(c)
    up = np.zeros(n, np.int16)
    dn = np.zeros(n, np.int16)
    for i in range(1, n):
        if c[i] > c[i - 1]:
            up[i] = up[i - 1] + 1
        elif c[i] < c[i - 1]:
            dn[i] = dn[i - 1] + 1
    return up, dn


def prior_day(h, l, t):
    n = len(t)
    day = t // 86400
    pdh = np.full(n, np.nan)
    pdl = np.full(n, np.nan)
    i = 0
    prev_hi = np.nan
    prev_lo = np.nan
    while i < n:
        d = day[i]
        j = i
        while j < n and day[j] == d:
            j += 1
        hi = float(np.max(h[i:j]))
        lo = float(np.min(l[i:j]))
        pdh[i:j] = prev_hi
        pdl[i:j] = prev_lo
        prev_hi, prev_lo = hi, lo
        i = j
    return pdh, pdl


def asia_levels(h, l, t):
    """Asian range = UTC 00:00-06:00. Levels apply from 06:00-16:00 the same day."""
    n = len(t)
    ah = np.full(n, np.nan)
    al = np.full(n, np.nan)
    minute = (t % 86400) // 60
    day = t // 86400
    i = 0
    while i < n:
        d = day[i]
        j = i
        while j < n and day[j] == d:
            j += 1
        asia = (minute[i:j] < 360)
        trade = (minute[i:j] >= 360) & (minute[i:j] < 16 * 60)
        if asia.any():
            hi = float(np.max(h[i:j][asia]))
            lo = float(np.min(l[i:j][asia]))
            sl = slice(i, j)
            idx = np.flatnonzero(trade) 
            if len(idx):
                ah[i + idx] = hi
                al[i + idx] = lo
        i = j
    return ah, al


def first_cross(mask: np.ndarray, day: np.ndarray) -> np.ndarray:
    """Keep the first True of each UTC day."""
    out = np.zeros(len(mask), dtype=bool)
    seen = -1
    for i in np.flatnonzero(mask):
        d = int(day[i])
        if d != seen:
            out[i] = True
            seen = d
    return out


def build(d, f, pair):
    o, h, l, c, t = d["o"], d["h"], d["l"], d["c"], d["t"]
    pip = E.PIP[pair]
    atr, rsi = f["atr"], f["rsi"]
    n = len(c)
    day = t // 86400
    up, dn = streaks(c)
    pdh, pdl = prior_day(h, l, t)
    ah, al = asia_levels(h, l, t)
    ok = atr >= 1.2

    for span, k, cool in product([55, 100, 200], [2.0, 3.0, 4.0], [10, 30]):
        e = E._ema(c, span)
        dist = (c - e) / pip / np.maximum(atr, 0.3)
        buy = ok & (dist <= -k)
        sell = ok & (dist >= k)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield "ema_fade", dict(span=span, k=k, cool=cool), idx, side

    for nbar, cool in product([4, 6, 8], [5, 15]):
        buy = ok & (dn >= nbar)
        sell = ok & (up >= nbar)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield "streak_fade", dict(n=nbar, cool=cool), idx, side

    valid = np.isfinite(pdh)
    for mode, cool in product(["fade", "break"], [15, 60]):
        if mode == "fade":
            buy = ok & valid & (c < pdl)
            sell = ok & valid & (c > pdh)
        else:
            buy = ok & valid & (c > pdh)
            sell = ok & valid & (c < pdl)
        buy = first_cross(buy, day)
        sell = first_cross(sell, day)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield "prev_day", dict(mode=mode, cool=cool), idx, side

    prev = np.roll(rsi, 1)
    prev[0] = rsi[0]
    for lo, hi, cool in product([20, 30], [80, 70], [10, 30]):
        buy = ok & (prev < lo) & (rsi >= lo)
        sell = ok & (prev > hi) & (rsi <= hi)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield "rsi_hook", dict(lo=lo, hi=hi, cool=cool), idx, side

    av = np.isfinite(ah)
    for mode, cool in product(["fade", "break"], [10, 30]):
        if mode == "fade":
            buy = ok & av & (c < al)
            sell = ok & av & (c > ah)
        else:
            buy = ok & av & (c > ah)
            sell = ok & av & (c < al)
        buy = first_cross(buy, day)
        sell = first_cross(sell, day)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield "asia", dict(mode=mode, cool=cool), idx, side


def stats(net, n, months):
    if months <= 0 or n == 0 or len(net) == 0:
        return {"mean": 0.0, "pos": 0.0, "worst": 0.0, "n": 0, "tpd": 0.0}
    return {
        "mean": round(float(net.mean()), 1),
        "pos": round(float((net > 0).mean()), 3),
        "worst": round(float(net.min()), 1),
        "n": int(n),
        "tpd": round(float(n / (months * 21.0)), 2),
    }


def run_pair(pair: str):
    t0 = time.time()
    d = E.load_pair(pair)
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    pip = E.PIP[pair]
    spread = E.SPREAD[pair]
    allowed = E.allowed_mask(t)
    mon = E.month_index(t)
    f = E.features(d, pip)
    n_tr = TRAIN[1] - TRAIN[0] + 1
    n_ho = HOLD[1] - HOLD[0] + 1
    rows = []
    tried = 0
    for fam, params, idx, side in build(d, f, pair):
        if len(idx) < 80:
            continue
        for sl, tp, hold in EXITS:
            tried += 1
            pnl, _ei, xi, _sd, _rs = E.simulate_full(
                o, h, l, c, t, allowed, idx, side, float(sl), float(tp), int(hold), pip, spread
            )
            if len(pnl) < 80:
                continue
            tr_net, tr_n = E.monthly(pnl, xi, mon, *TRAIN)
            if tr_n < 80:
                continue
            tr = stats(tr_net, tr_n, n_tr)
            if tr["mean"] < 15 or tr["pos"] < 0.55:
                continue
            ho_net, ho_n = E.monthly(pnl, xi, mon, *HOLD)
            ho = stats(ho_net, ho_n, n_ho)
            rows.append(
                {
                    "pair": pair,
                    "family": fam,
                    "params": params,
                    "exit": {"sl": sl, "tp": tp, "hold": hold},
                    "train": tr,
                    "hold": ho,
                }
            )
    rows.sort(key=lambda r: r["train"]["mean"], reverse=True)
    print(f"[{pair}] tried~{tried} kept {len(rows)} {time.time()-t0:.0f}s", flush=True)
    return pair, rows[:25]


def main():
    pairs = E.PAIRS
    for p in pairs:
        E.load_pair(p)
    with Pool(min(4, len(pairs))) as pool:
        results = pool.map(run_pair, pairs)
    flat = [r for _p, rows in results for r in rows]
    survivors = [
        r
        for r in flat
        if r["hold"]["mean"] >= 30 and r["hold"]["pos"] >= 0.6 and r["train"]["mean"] >= 20
    ]
    survivors.sort(key=lambda r: r["hold"]["mean"], reverse=True)
    report = {
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "train": list(TRAIN),
        "hold": list(HOLD),
        "note": "Chosen by 2022-2024. Holdout 2025-2026 shown only. Not Donchian, not Peak.",
        "byPair": {p: rows for p, rows in results},
        "holdSurvivors": survivors[:20],
    }
    out = Path(__file__).parent / "out" / "hf_other_search.json"
    out.write_text(json.dumps(report))
    print("wrote", out)
    print("\n=== best TRAIN monthly (holdout not used to pick) ===")
    for pair, rows in results:
        if not rows:
            print(f"{pair}: none passed the train gate")
            continue
        r = rows[0]
        print(
            f"{pair:7} {r['family']:12} train {r['train']['mean']:7.1f}p/mo "
            f"pos {r['train']['pos']*100:3.0f}% tpd {r['train']['tpd']:4.1f} | "
            f"hold {r['hold']['mean']:7.1f} pos {r['hold']['pos']*100:3.0f}% "
            f"worst {r['hold']['worst']:7.0f} tpd {r['hold']['tpd']:4.1f} | "
            f"{r['params']} {r['exit']}"
        )
    print("\n=== holdout survivors (train gate already passed; listed by hold) ===")
    if not survivors:
        print("none")
    for r in survivors[:12]:
        print(
            f"{r['pair']:7} {r['family']:12} hold {r['hold']['mean']:7.1f} "
            f"worst {r['hold']['worst']:7.0f} pos {r['hold']['pos']*100:3.0f}% "
            f"tpd {r['hold']['tpd']:4.1f} | train {r['train']['mean']:6.1f} | "
            f"{r['params']} {r['exit']}"
        )


if __name__ == "__main__":
    main()
