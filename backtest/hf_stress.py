#!/usr/bin/env python3
"""
Stress-test the Donchian-fade finding: year-by-year, extra cost per trade,
parameter neighbourhood, other pairs, hour-of-day, side split.

Run: python3 backtest/hf_stress.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E  # noqa: E402

D = {}


def get(pair):
    if pair not in D:
        d = E.load_pair(pair)
        D[pair] = dict(
            d=d,
            allowed=E.allowed_mask(d["t"]),
            mon=E.month_index(d["t"]),
            f=E.features(d, E.PIP[pair]),
        )
    return D[pair]


def run(pair, N, atr_min, cool, mode, sl, tp, hold, extra=0.0):
    g = get(pair)
    d, f = g["d"], g["f"]
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    hh = E._rolling_max(h, N)
    ll = E._rolling_min(l, N)
    ok = f["atr"] >= atr_min
    up, dn = (c > hh) & ok, (c < ll) & ok
    buy, sell = (dn, up) if mode == "fade" else (up, dn)
    idx, side = E.sig_from_masks(buy, sell, cool)
    pnl, ei = E.simulate(
        o, h, l, c, t, g["allowed"], idx, side, float(sl), float(tp), int(hold),
        E.PIP[pair], E.SPREAD[pair] + extra,
    )
    return pnl, ei, side, idx, g


def summarize(pnl, ei, g):
    mon = g["mon"]
    rows = {}
    for y in range(2022, 2027):
        lo = (y - 1970) * 12
        hi = lo + 11 if y < 2026 else E.M_END
        net, n = E.monthly(pnl, ei, mon, lo, hi)
        rows[y] = (net.mean(), (net > 0).mean(), n)
    tr, ntr = E.monthly(pnl, ei, mon, *(E.M_2022_01, E.M_2025_01 - 1))
    ho, nho = E.monthly(pnl, ei, mon, *(E.M_2025_01, E.M_END))
    return rows, tr, ho, ntr, nho


def line(label, pnl, ei, g):
    rows, tr, ho, ntr, nho = summarize(pnl, ei, g)
    ys = " ".join(f"{y}:{rows[y][0]:6.0f}" for y in rows)
    print(
        f"{label:34s} train {tr.mean():6.1f} ({(tr>0).mean()*100:3.0f}%) hold {ho.mean():6.1f} ({(ho>0).mean()*100:3.0f}%) "
        f"n/mo {((ntr+nho)/59):5.0f} ev/trade {pnl.mean():5.2f} | {ys}"
    )


print("== A) cost stress on USDJPY Donchian-fade N40 atr>=1.6 cool5 SL16 TP40 hold30 ==")
for extra in [0.0, 0.1, 0.2, 0.3, 0.5]:
    pnl, ei, side, idx, g = run("USDJPY", 40, 1.6, 5, "fade", 16, 40, 30, extra)
    line(f"extra cost +{extra:.1f}p/trade", pnl, ei, g)

print("\n== B) parameter neighbourhood (extra 0.0) USDJPY fade ==")
for N in [30, 40, 50, 60]:
    for hold in [15, 20, 30, 45]:
        pnl, ei, side, idx, g = run("USDJPY", N, 1.6, 5, "fade", 16, 40, hold)
        line(f"N{N} hold{hold}", pnl, ei, g)

print("\n== C) same rule on the other pairs (N40 atr>=1.6 fade SL16 TP40 hold30) ==")
for pair in E.PAIRS:
    pnl, ei, side, idx, g = run(pair, 40, 1.6, 5, "fade", 16, 40, 30)
    line(pair, pnl, ei, g)

print("\n== D) side split + exit-reason split, USDJPY base config ==")
pnl, ei, side, idx, g = run("USDJPY", 40, 1.6, 5, "fade", 16, 40, 30)
# Re-run per side to attribute
import numpy as np  # noqa: E402,F811
t, o, h, l, c = g["d"]["t"], g["d"]["o"], g["d"]["h"], g["d"]["l"], g["d"]["c"]
for sd, name in [(1, "BUY"), (-1, "SELL")]:
    m = side == sd
    p2, e2 = E.simulate(o, h, l, c, t, g["allowed"], idx[m], side[m], 16.0, 40.0, 30, 0.01, 0.2)
    line(name, p2, e2, g)

print("\n== E) UTC hour-of-day net pips/month (base config) ==")
hours = (t[ei] % 86400) // 3600
for hr in range(0, 18):
    sel = hours == hr
    if sel.sum() < 50:
        continue
    print(f"  {hr:02d}:00 UTC  n={int(sel.sum()):6d}  net/mo {pnl[sel].sum()/59:7.1f}  ev {pnl[sel].mean():6.2f}")
