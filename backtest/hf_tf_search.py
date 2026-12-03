#!/usr/bin/env python3
"""
Slower-timeframe search (M5/M15/M30/H1) for USDJPY: Donchian fade/trend with BE exits.

Protocol: select on TRAIN 2020-2023, check VALIDATION 2024, report TEST 2025-2026 only for the
train+val winners (test never used to pick).  Cost 0.3p/trade, GMO principal hours only.
The number of combinations tried is printed so the multiple-testing burden is visible.

Run: python3 backtest/hf_tf_search.py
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
pip = E.PIP[PAIR]
d1 = E.load_pair(PAIR)
M0 = (2020 - 1970) * 12
M1 = E.M_END
NM = M1 - M0 + 1


def resample(d, k):
    t = d["t"]
    bucket = t // (60 * k)
    b = np.r_[0, np.flatnonzero(bucket[1:] != bucket[:-1]) + 1, len(t)]
    n = len(b) - 1
    out = dict(
        t=np.array([bucket[b[i]] * 60 * k for i in range(n)], dtype=np.int64),
        o=np.array([d["o"][b[i]] for i in range(n)]),
        h=np.array([d["h"][b[i]:b[i + 1]].max() for i in range(n)]),
        l=np.array([d["l"][b[i]:b[i + 1]].min() for i in range(n)]),
        c=np.array([d["c"][b[i + 1] - 1] for i in range(n)]),
    )
    return out


def atr_series(d, w=14):
    c = d["c"]
    pc = np.r_[c[0], c[:-1]]
    tr = np.maximum(d["h"] - d["l"], np.maximum(np.abs(d["h"] - pc), np.abs(d["l"] - pc)))
    return E.rolling_mean(tr, w) / pip


rows = []
tried = 0
for k in [5, 15, 30, 60]:
    d = resample(d1, k)
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    atr = atr_series(d)
    allowed = E.allowed_mask(t)
    mon = E.month_index(t)
    hour = (t % 86400) // 3600
    gap = 2.5 * 60 * k
    valid = np.isfinite(atr)
    for N, q, cool, mode in product([10, 20, 40, 60], [0.0, 0.4, 0.7], [2, 6], ["fade", "trend"]):
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        thr = np.nanquantile(atr[t < 1672531200], q) if q > 0 else 0.0  # 2023-01-01: quantile from train only
        ok = valid & (atr >= thr) & ~np.isin(hour, [0, 12])
        up, dn = ok & (c > hh), ok & (c < ll)
        buy, sell = (dn, up) if mode == "fade" else (up, dn)
        idx, side = E.sig_from_masks(buy, sell, cool)
        if len(idx) < 300:
            continue
        medatr = float(np.nanmedian(atr[t < 1672531200]))
        for slm, rr, hold, be in product([1.0, 1.5, 2.5, 4.0], [1.5, 3.0], [6, 12, 24], [0.0, 0.6]):
            sl = round(slm * medatr, 1)
            tp = round(sl * rr, 1)
            tried += 1
            pnl, ei, xi, sd, rs = E.simulate_be(o, h, l, c, t, allowed, idx, side, sl, tp, int(hold), pip, COST, round(sl * be, 1) if be else 0.0, 1.0, 0.0, gap)
            if len(pnl) < 300:
                continue
            net = np.bincount(mon[xi] - M0, weights=pnl, minlength=NM)[:NM]
            ntr = np.bincount(mon[xi] - M0, minlength=NM)[:NM]
            rows.append(
                dict(k=k, N=N, q=q, cool=cool, mode=mode, sl=sl, tp=tp, hold=hold, be=be, net=net, n=ntr)
            )

print(f"combinations tried: {tried}  (kept {len(rows)})")
TR = slice(0, 48)  # 2020-2023
VA = slice(48, 60)  # 2024
TE = slice(60, NM)  # 2025-2026-11
sc = []
for r in rows:
    tr, va = r["net"][TR], r["net"][VA]
    pos = (tr > 0).mean()
    sc.append((tr.mean() if pos >= 0.5 and va.mean() > 0 else -1e9))
order = np.argsort(-np.array(sc))[:15]
print("\nTop by TRAIN mean (needs VAL>0). monthly pips; TEST shown last")
print("tf  N  q   cool mode  SL   TP   hold be | train   val   TEST | test m+ | trades/mo(test)")
for i in order:
    r = rows[i]
    if sc[i] < -1e8:
        break
    print(
        f"M{r['k']:<3d}{r['N']:<3d}{r['q']:<4}{r['cool']:<3d}{r['mode']:6s}{r['sl']:<5}{r['tp']:<6}{r['hold']:<5d}{r['be']:<3} | "
        f"{r['net'][TR].mean():6.1f} {r['net'][VA].mean():6.1f} {r['net'][TE].mean():6.1f} | {(r['net'][TE]>0).mean()*100:3.0f}% | {r['n'][TE].mean():5.0f}"
    )

# how many combos look good in TEST at all, relative to what train+val promised (multiplicity check)
good_tv = [r for r, s in zip(rows, sc) if s > 30]
print(f"\ncombos with train>=30p/mo & val>0: {len(good_tv)}; of those test>0: {sum(r['net'][TE].mean()>0 for r in good_tv)}, test>=30: {sum(r['net'][TE].mean()>=30 for r in good_tv)}")
allm = np.array([r["net"][TE].mean() for r in rows])
print(f"ALL kept combos: test mean median {np.median(allm):.1f}, share>0 {np.mean(allm>0)*100:.0f}%, share>=50p {np.mean(allm>=50)*100:.1f}%")
