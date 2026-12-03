#!/usr/bin/env python3
"""
Level-based families on USDJPY M1: prior-day high/low, Asia-range (UTC 0-6) breaks, round numbers.
Select on TRAIN 2020-2023 with VAL 2024>0; report TEST 2025-2026 only for those.  Cost 0.3p.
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
n = len(t)
allowed = E.allowed_mask(t)
mon = E.month_index(t)
hour = (t % 86400) // 3600
tod = (t % 86400) // 60
day = t // 86400
M0 = (2020 - 1970) * 12
NM = E.M_END - M0 + 1
atr = E.features(d, pip)["atr"]

db = np.r_[0, np.flatnonzero(day[1:] != day[:-1]) + 1, n]
bar_day = np.repeat(np.arange(len(db) - 1), np.diff(db))
d_hi = np.array([h[db[i]:db[i + 1]].max() for i in range(len(db) - 1)])
d_lo = np.array([l[db[i]:db[i + 1]].min() for i in range(len(db) - 1)])
pdh = np.where(bar_day >= 1, d_hi[np.maximum(bar_day - 1, 0)], np.nan)
pdl = np.where(bar_day >= 1, d_lo[np.maximum(bar_day - 1, 0)], np.nan)

# Asia range (UTC 00:00-06:00) of the same UTC day, known only after 06:00
asia_hi = np.full(n, np.nan)
asia_lo = np.full(n, np.nan)
for i in range(len(db) - 1):
    a, b = db[i], db[i + 1]
    m = (tod[a:b] < 360)
    if m.sum() >= 200:
        hi, lo = h[a:b][m].max(), l[a:b][m].min()
        post = tod[a:b] >= 360
        asia_hi[a:b][post] = hi
        asia_lo[a:b][post] = lo


def first_cross(level_hi, level_lo, window=None):
    """First bar per UTC day whose close crosses the level (cross from inside)."""
    up = (c > level_hi) & (shift_c <= level_hi)
    dn = (c < level_lo) & (shift_c >= level_lo)
    if window is not None:
        up &= window
        dn &= window
    # keep only the first of each kind per day
    out_up = np.zeros(n, bool)
    out_dn = np.zeros(n, bool)
    seen_up = -1
    seen_dn = -1
    for i in np.flatnonzero(up | dn):
        dd = day[i]
        if up[i] and seen_up != dd:
            out_up[i] = True
            seen_up = dd
        if dn[i] and seen_dn != dd:
            out_dn[i] = True
            seen_dn = dd
    return out_up, out_dn


shift_c = np.r_[c[0], c[:-1]]
fams = {}
u, dn_ = first_cross(pdh, pdl)
fams["prevday"] = (u, dn_)
u, dn_ = first_cross(asia_hi, asia_lo, window=(tod >= 360) & (tod < 840))
fams["asia"] = (u, dn_)

# round numbers: 0.50 yen grid; trigger when close comes within 3 pips of a level having been > 6 pips away 10 bars ago
grid = 0.5
lvl = np.round(c / grid) * grid
dist = (c - lvl) / pip
prev10 = np.r_[np.full(10, np.nan), ((c[:-10] - lvl[10:]) / pip)]
near_from_below = (np.abs(dist) <= 3) & (prev10 <= -6)  # approached from below
near_from_above = (np.abs(dist) <= 3) & (prev10 >= 6)
fams["round"] = (near_from_below, near_from_above)  # 'up' = arriving from below

TR, VA, TE = slice(0, 48), slice(48, 60), slice(60, NM)
rows = []
tried = 0
for fam, (U, D) in fams.items():
    for mode, cool, atrmin in product(["fade", "trend"], [5, 30], [0.0, 1.5]):
        ok = (atr >= atrmin) if atrmin else np.ones(n, bool)
        up, dn = U & ok, D & ok
        buy, sell = (dn, up) if mode == "fade" else (up, dn)
        if fam == "round" and mode == "trend":
            buy, sell = up, dn  # breakthrough in the arrival direction
        if fam == "round" and mode == "fade":
            buy, sell = up == False, up == False  # placeholder replaced below
            buy, sell = D & ok, U & ok  # arriving from below -> SELL fade at the level; from above -> BUY
        idx, side = E.sig_from_masks(buy, sell, cool)
        if len(idx) < 200:
            continue
        for sl, rr, hold, be in product([10, 16, 25], [1.0, 2.0], [15, 30, 60], [0.0, 0.6]):
            tried += 1
            pnl, ei, xi, sd, rs = E.simulate_be(o, h, l, c, t, allowed, idx, side, float(sl), float(sl * rr), int(hold), pip, COST, round(sl * be, 1) if be else 0.0, 1.0, 0.0)
            if len(pnl) < 200:
                continue
            net = np.bincount(mon[xi] - M0, weights=pnl, minlength=NM)[:NM]
            cnt = np.bincount(mon[xi] - M0, minlength=NM)[:NM]
            rows.append(dict(fam=fam, mode=mode, cool=cool, atr=atrmin, sl=sl, rr=rr, hold=hold, be=be, net=net, n=cnt))

print(f"combinations tried: {tried}")
sc = []
for r in rows:
    tr, va = r["net"][TR], r["net"][VA]
    sc.append(tr.mean() if (tr > 0).mean() >= 0.5 and va.mean() > 0 else -1e9)
order = np.argsort(-np.array(sc))[:12]
print("fam     mode  cool atr  SL rr hold be | train    val   TEST | test m+ | n/mo")
for i in order:
    if sc[i] < -1e8:
        break
    r = rows[i]
    print(f"{r['fam']:8s}{r['mode']:6s}{r['cool']:<5d}{r['atr']:<5}{r['sl']:<4d}{r['rr']:<4}{r['hold']:<5d}{r['be']:<3} | {r['net'][TR].mean():6.1f} {r['net'][VA].mean():6.1f} {r['net'][TE].mean():6.1f} | {(r['net'][TE]>0).mean()*100:3.0f}% | {r['n'][TE].mean():5.0f}")
allm = np.array([r["net"][TE].mean() for r in rows])
print(f"ALL combos: test mean median {np.median(allm):.1f}, share>0 {np.mean(allm>0)*100:.0f}%, share>=50p {np.mean(allm>=50)*100:.1f}%  best {allm.max():.1f}")
