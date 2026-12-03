#!/usr/bin/env python3
"""
Risk countermeasures for the USDJPY Donchian fade, judged on risk-adjusted
metrics (not just mean).  Cost 0.3p/trade.  Train 2022-24 vs hold 2025-26.

Countermeasures:
  A  day-trend guard   : skip fading AGAINST a day move >= X pips (UTC-day open)
  B  vol-spike guard   : skip when ATR > k x trailing-day median ATR
  C  cluster cap       : after 2 same-direction SL within 60 min, pause that side 60 min
  D  tighter risk      : SL/hold smaller (lower per-trade sigma)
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
f = E.features(d, pip)
atr = f["atr"]
hour = (t % 86400) // 3600
mon_all = E.month_index(t)
hh40 = {}
ll40 = {}

# UTC-day open for each bar
day = t // 86400
first = np.r_[True, day[1:] != day[:-1]]
day_open = np.empty(len(t))
cur = o[0]
for i in range(len(t)):
    if first[i]:
        cur = o[i]
    day_open[i] = cur
move = (c - day_open) / pip

# trailing-day median ATR (1440 bars) — cheap: rolling over blocks of 60 bars
blk = 60
atr_med = np.full(len(t), np.nan)
nb = len(t) // blk
bm = np.array([np.nanmedian(atr[i * blk:(i + 1) * blk]) for i in range(nb)])
for b in range(24, nb):
    atr_med[b * blk:(b + 1) * blk] = np.nanmedian(bm[b - 24:b])
atr_med[: 24 * blk] = np.nan

START = 1640995200  # 2022-01-01


def cluster_cap(pnl, ei, xi, sd, rs, minutes=60, k=2):
    keep = np.ones(len(pnl), bool)
    last_sl = {1: [], -1: []}
    for n in range(len(pnl)):
        s = int(sd[n])
        tt = t[ei[n]]
        recent = [x for x in last_sl[s] if tt - x <= minutes * 60]
        last_sl[s] = recent
        if len(recent) >= k:
            keep[n] = False
            continue
        if rs[n] == 0:
            last_sl[s].append(t[xi[n]])
    return keep


def evaluate(N=40, atr_min=2.0, sl=16, tp=60, hold=45, trend_x=None, spike_k=None, cluster=False, dcap=None):
    key = N
    if key not in hh40:
        hh40[key] = E._rolling_max(h, N)
        ll40[key] = E._rolling_min(l, N)
    hh, ll = hh40[key], ll40[key]
    ok = (atr + 1e-6 >= atr_min) & ~np.isin(hour, [0, 12])
    if spike_k:
        ok &= ~(atr > spike_k * np.nan_to_num(atr_med, nan=1e9))
    sell = ok & (c > hh)
    buy = ok & (c < ll)
    if trend_x:
        sell &= ~(move >= trend_x)
        buy &= ~(move <= -trend_x)
    idx, side = E.sig_from_masks(buy, sell, 5)
    pnl, ei, xi, sd, rs = E.simulate_full(o, h, l, c, t, allowed, idx, side, float(sl), float(tp), int(hold), pip, E.SPREAD[PAIR] + (COST - E.SPREAD[PAIR]))
    s = t[ei] >= START
    pnl, ei, xi, sd, rs = pnl[s], ei[s], xi[s], sd[s], rs[s]
    if cluster:
        k = cluster_cap(pnl, ei, xi, sd, rs)
        pnl, ei, xi, sd, rs = pnl[k], ei[k], xi[k], sd[k], rs[k]
    if dcap:
        jd = (t[xi] + 9 * 3600) // 86400
        keep = np.ones(len(pnl), bool)
        cum, cd = 0.0, -1
        for n in range(len(pnl)):
            if jd[n] != cd:
                cd, cum = jd[n], 0.0
            if cum <= -dcap:
                keep[n] = False
                continue
            cum += pnl[n]
        pnl, ei, xi, sd, rs = pnl[keep], ei[keep], xi[keep], sd[keep], rs[keep]
    m = mon_all[xi]
    months = np.arange(E.M_2022_01, E.M_END + 1)
    net = np.bincount(m - E.M_2022_01, weights=pnl, minlength=len(months))
    tr = net[: 36]
    ho = net[36:]
    jd = (t[xi] + 9 * 3600) // 86400
    dn = {}
    for x, dd in zip(pnl, jd):
        dn[dd] = dn.get(dd, 0.0) + x
    dv = np.array(list(dn.values()))
    cum = np.cumsum(pnl)
    maxdd = float((np.maximum.accumulate(cum) - cum).max())
    return dict(
        mean=net.mean(), std=net.std(), worst=net.min(), worst_day=dv.min(), maxdd=maxdd,
        tr=tr.mean(), ho=ho.mean(), pos=(net > 0).mean() * 100,
        n_day=len(pnl) / len(dv), sr=net.mean() / max(net.std(), 1e-9), calmar=net.mean() * 12 / max(maxdd, 1),
    )


def row(label, r):
    print(
        f"{label:44s} mean {r['mean']:6.1f} std {r['std']:5.0f} SR {r['sr']:4.2f} worstM {r['worst']:6.0f} "
        f"worstD {r['worst_day']:6.0f} maxDD {r['maxdd']:5.0f} Calmar {r['calmar']:4.2f} | tr {r['tr']:6.1f} ho {r['ho']:6.1f} | m+ {r['pos']:3.0f}% n/d {r['n_day']:4.1f}"
    )


print("== baseline & A: day-trend guard (skip fading against a day move >= X pips) ==")
row("base N40 atr2 SL16 TP60 H45", evaluate())
for x in [40, 60, 80, 100, 130]:
    row(f"A trend_x={x}", evaluate(trend_x=x))

print("\n== B: vol-spike guard (ATR > k x trailing-day median) ==")
for k in [1.6, 2.0, 2.5, 3.0]:
    row(f"B spike_k={k}", evaluate(spike_k=k))

print("\n== C: cluster cap (2 same-side SL in 60min -> pause that side 60min) ==")
row("C cluster", evaluate(cluster=True))

print("\n== D: tighter risk (lower per-trade sigma) ==")
for sl, hold in [(16, 45), (12, 45), (12, 30), (10, 30), (8, 20), (20, 60)]:
    row(f"D SL{sl} H{hold}", evaluate(sl=sl, tp=60, hold=hold))

print("\n== combinations ==")
for tx, sk, cl, dc, sl, hold in [
    (80, None, False, None, 16, 45),
    (60, None, False, None, 16, 45),
    (80, None, True, None, 16, 45),
    (80, 2.5, False, None, 16, 45),
    (80, None, False, 64, 16, 45),
    (60, None, True, 64, 16, 45),
    (80, None, False, None, 12, 30),
    (60, None, False, None, 12, 30),
    (60, None, True, 64, 12, 30),
    (80, 2.5, True, 64, 12, 30),
]:
    row(f"x{tx} spike{sk} cl{int(cl)} dcap{dc} SL{sl} H{hold}", evaluate(trend_x=tx, spike_k=sk, cluster=cl, dcap=dc, sl=sl, hold=hold))
