#!/usr/bin/env python3
"""
Complement test: slow trend-following (daily Donchian breakout, turtle-style) as a hedge to the
negative-skew USDJPY Donchian fade.  Daily mark-to-market, GMO spread, monthly series 2022-01..2026-11.

Run: python3 backtest/hf_trend_complement.py
"""
from __future__ import annotations

import sys
from itertools import product
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E

M0, M1 = E.M_2022_01, E.M_END
NM = M1 - M0 + 1
SLIP = 0.5  # extra pips per entry/exit on top of GMO spread (daily system: fills are loose)


# ---------------------------------------------------------------- core fade series (final spec)
def fade_monthly(cost=0.3):
    d = E.load_pair("USDJPY")
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    pip = E.PIP["USDJPY"]
    allowed = E.allowed_mask(t)
    atr = E.features(d, pip)["atr"]
    hour = (t % 86400) // 3600
    ok = (atr + 1e-6 >= 2.0) & ~np.isin(hour, [0, 12])
    hh = E._rolling_max(h, 40)
    ll = E._rolling_min(l, 40)
    idx, side = E.sig_from_masks(ok & (c < ll), ok & (c > hh), 5)
    pnl, ei, xi, sd, rs = E.simulate_be(o, h, l, c, t, allowed, idx, side, 16.0, 60.0, 45, pip, cost, 10.0, 1.0, 0.0)
    s = t[ei] >= 1640995200
    mon = E.month_index(t)[xi[s]]
    return np.bincount(mon - M0, weights=pnl[s], minlength=NM)


# ---------------------------------------------------------------- daily bars from M1
def daily_bars(pair):
    d = E.load_pair(pair)
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    day = (t + 9 * 3600) // 86400
    b = np.r_[0, np.flatnonzero(day[1:] != day[:-1]) + 1, len(t)]
    n = len(b) - 1
    D = dict(
        day=np.array([day[b[i]] for i in range(n)]),
        o=np.array([o[b[i]] for i in range(n)]),
        h=np.array([h[b[i]:b[i + 1]].max() for i in range(n)]),
        l=np.array([l[b[i]:b[i + 1]].min() for i in range(n)]),
        c=np.array([c[b[i + 1] - 1] for i in range(n)]),
        t=np.array([t[b[i]] for i in range(n)]),
    )
    # drop thin weekend/holiday stubs
    cnt = np.diff(b)
    keep = cnt >= 200
    return {k: v[keep] for k, v in D.items()}


def trend_monthly(pair, N, M, atr_mult, cost):
    D = daily_bars(pair)
    pip = E.PIP[pair]
    o, h, l, c, t = D["o"], D["h"], D["l"], D["c"], D["t"]
    n = len(c)
    tr = np.maximum(h - l, np.maximum(np.abs(h - np.r_[c[0], c[:-1]]), np.abs(l - np.r_[c[0], c[:-1]])))
    atr20 = np.full(n, np.nan)
    for i in range(20, n):
        atr20[i] = tr[i - 20:i].mean()
    pos = 0
    entry = 0.0
    stop = 0.0
    mtm = np.zeros(n)
    for i in range(max(N, 21), n):
        # --- exits/stops first (using today's bar), then daily mark-to-market
        if pos != 0:
            hit = (pos == 1 and l[i] <= stop) or (pos == -1 and h[i] >= stop)
            if hit:
                px = stop
                mtm[i] += pos * (px - c[i - 1]) / pip - (E.SPREAD[pair] + SLIP) / 2 * 0  # spread charged at entry
                mtm[i] -= (E.SPREAD[pair] + cost) / 2
                pos = 0
            else:
                mtm[i] += pos * (c[i] - c[i - 1]) / pip
                # system exit on close beyond opposite M-day channel
                lo = l[i - M:i].min()
                hi = h[i - M:i].max()
                if (pos == 1 and c[i] < lo) or (pos == -1 and c[i] > hi):
                    mtm[i] -= (E.SPREAD[pair] + cost) / 2
                    pos = 0
        if pos == 0:
            hi = h[i - N:i].max()
            lo = l[i - N:i].min()
            # breakout today -> enter at the close (conservative: no intraday fill)
            if c[i] > hi:
                pos, entry = 1, c[i]
            elif c[i] < lo:
                pos, entry = -1, c[i]
            if pos != 0:
                stop = entry - pos * atr_mult * atr20[i]
                mtm[i] -= (E.SPREAD[pair] + cost) / 2
    mon = E.month_index(t)
    out = np.zeros(NM)
    for i in range(n):
        k = mon[i] - M0
        if 0 <= k < NM:
            out[k] += mtm[i]
    return out


def stats(net, label):
    cum = np.cumsum(net)
    dd = (np.maximum.accumulate(cum) - cum).max()
    print(
        f"{label:34s} mean {net.mean():6.1f} std {net.std():5.0f} SR {net.mean()/max(net.std(),1e-9):5.2f} "
        f"worstM {net.min():6.0f} maxDD(m) {dd:6.0f} m+ {(net>0).mean()*100:3.0f}% | tr {net[:36].mean():6.1f} ho {net[36:].mean():6.1f}"
    )


fade = fade_monthly()
stats(fade, "USDJPY Donchian fade (core)")

print("\n== daily trend-following per pair (one unit, pips) — corr with the fade ==")
PAIRS = ["USDJPY", "EURJPY", "EURUSD", "AUDJPY", "GBPJPY"]
res = {}
for N, M, am in [(20, 10, 3.0), (40, 20, 3.0), (55, 20, 4.0)]:
    tot = np.zeros(NM)
    print(f"-- N{N}/M{M} stop {am}xATR --")
    for p in PAIRS:
        net = trend_monthly(p, N, M, am, 0.0)
        tot += net
        corr = np.corrcoef(net, fade)[0, 1]
        stats(net, f"  {p}")
        print(f"      corr with fade {corr:5.2f}")
    res[(N, M, am)] = tot
    stats(tot, f"  basket of 5 (N{N}/M{M})")
    print(f"      basket corr with fade {np.corrcoef(tot, fade)[0,1]:5.2f}")

print("\n== portfolio: fade + w x trend basket (JPY-pip units) ==")
for key, tot in res.items():
    print(f"-- trend N{key[0]}/M{key[1]} --")
    for w in [0.0, 0.25, 0.5, 1.0]:
        stats(fade + w * tot, f"  fade + {w:4.2f} x trend")
