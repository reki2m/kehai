#!/usr/bin/env python3
"""
Trend-aligned fades: only take the fade side that agrees with the PRIOR k-day trend
(buy dips in an uptrend, sell rallies in a downtrend).  Uses only data known before the day.

Variants:
  align   : block the counter-trend side when |trend| >= X; both sides when flat
  align0  : like align, and sit out entirely when |trend| < flatX
Judged: train 2022-24 vs hold 2025-26, cost 0.3p.
"""
from __future__ import annotations

import sys
from itertools import product
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E

PAIR = "USDJPY"
COST = 0.3
d = E.load_pair(PAIR)
t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
pip = E.PIP[PAIR]
allowed = E.allowed_mask(t)
atr = E.features(d, pip)["atr"]
hour = (t % 86400) // 3600
mon_all = E.month_index(t)
hh = E._rolling_max(h, 40)
ll = E._rolling_min(l, 40)
ok = (atr + 1e-6 >= 2.0) & ~np.isin(hour, [0, 12])
START = 1640995200

# daily closes on the JST day grid
days_all = (t + 9 * 3600) // 86400
bounds = np.r_[0, np.flatnonzero(days_all[1:] != days_all[:-1]) + 1, len(t)]
d_close = np.array([c[bounds[i + 1] - 1] for i in range(len(bounds) - 1)])
bar_day = np.repeat(np.arange(len(bounds) - 1), np.diff(bounds))


def trend_series(k):
    tr = np.full(len(t), np.nan)
    di = bar_day
    ok_ = di - 1 - k >= 0
    tr[ok_] = (d_close[di[ok_] - 1] - d_close[di[ok_] - 1 - k]) / pip
    return tr


def evaluate(k=None, X=None, flatX=None, sl=16.0, hold=45, be=10.0):
    sell = ok & (c > hh)
    buy = ok & (c < ll)
    if k:
        tr = trend_series(k)
        up = tr >= X
        dn = tr <= -X
        sell &= ~up
        buy &= ~dn
        if flatX:
            flat = np.abs(tr) < flatX
            sell &= ~flat
            buy &= ~flat
        nan = np.isnan(tr)
        sell &= ~nan
        buy &= ~nan
    idx, side = E.sig_from_masks(buy, sell, 5)
    pnl, ei, xi, sd, rs = E.simulate_be(o, h, l, c, t, allowed, idx, side, sl, 60.0, hold, pip, COST, be, 1.0, 0.0)
    s = t[ei] >= START
    pnl, xi, sd = pnl[s], xi[s], sd[s]
    net = np.bincount(mon_all[xi] - E.M_2022_01, weights=pnl, minlength=E.M_END - E.M_2022_01 + 1)
    jd = (t[xi] + 9 * 3600) // 86400
    dn_ = {}
    for x, dd in zip(pnl, jd):
        dn_[dd] = dn_.get(dd, 0.0) + x
    dv = np.array(list(dn_.values()))
    cum = np.cumsum(pnl)
    mdd = float((np.maximum.accumulate(cum) - cum).max())
    return net, dv, mdd, len(pnl)


def row(lbl, r):
    net, dv, mdd, n = r
    print(
        f"{lbl:30s} mean {net.mean():6.1f} std {net.std():4.0f} SR {net.mean()/net.std():4.2f} worstM {net.min():5.0f} "
        f"worstD {dv.min():5.0f} maxDD {mdd:5.0f} Calmar {net.mean()*12/mdd:4.2f} | tr {net[:36].mean():6.1f} ho {net[36:].mean():6.1f} "
        f"| m+ {(net>0).mean()*100:3.0f}% n/d {n/len(dv):4.1f}"
    )


row("base", evaluate())
print("\n-- align (block counter-trend side when |prior k-day move| >= X) --")
for k, X in product([5, 10, 20, 40], [0, 50, 100, 200]):
    row(f"align k{k} X{X}", evaluate(k, X))
print("\n-- align + sit out when flat (|trend| < flatX) --")
for k, X, fx in product([10, 20, 40], [50, 100], [30, 60, 100]):
    if fx > X:
        continue
    row(f"align0 k{k} X{X} flat<{fx}", evaluate(k, X, fx))
