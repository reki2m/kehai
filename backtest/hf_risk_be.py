#!/usr/bin/env python3
"""Exit-structure countermeasures: break-even lock / trailing, judged on risk-adjusted metrics."""
from __future__ import annotations
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E

PAIR = "USDJPY"; COST = 0.3
d = E.load_pair(PAIR)
t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
pip = E.PIP[PAIR]; allowed = E.allowed_mask(t); atr = E.features(d, pip)["atr"]
hour = (t % 86400) // 3600; mon_all = E.month_index(t)
hh = E._rolling_max(h, 40); ll = E._rolling_min(l, 40)
ok = (atr + 1e-6 >= 2.0) & ~np.isin(hour, [0, 12])
idx, side = E.sig_from_masks(ok & (c < ll), ok & (c > hh), 5)
START = 1640995200


def ev(sl, tp, hold, be, lock, trail):
    pnl, ei, xi, sd, rs = E.simulate_be(o, h, l, c, t, allowed, idx, side, float(sl), float(tp), int(hold), pip, COST, float(be), float(lock), float(trail))
    s = t[ei] >= START
    pnl, xi, rs = pnl[s], xi[s], rs[s]
    net = np.bincount(mon_all[xi] - E.M_2022_01, weights=pnl, minlength=E.M_END - E.M_2022_01 + 1)
    jd = (t[xi] + 9 * 3600) // 86400
    dn = {}
    for x, dd in zip(pnl, jd): dn[dd] = dn.get(dd, 0.0) + x
    dv = np.array(list(dn.values())); cum = np.cumsum(pnl)
    mdd = float((np.maximum.accumulate(cum) - cum).max())
    return net.mean(), net.std(), net.min(), dv.min(), mdd, net[:36].mean(), net[36:].mean(), np.mean(rs == 0) * 100, len(pnl) / len(dv)


def row(lbl, r):
    print(f"{lbl:36s} mean {r[0]:6.1f} std {r[1]:4.0f} SR {r[0]/r[1]:4.2f} worstM {r[2]:6.0f} worstD {r[3]:6.0f} maxDD {r[4]:5.0f} Calmar {r[0]*12/r[4]:4.2f} | tr {r[5]:6.1f} ho {r[6]:6.1f} | SL% {r[7]:3.0f} n/d {r[8]:4.1f}")

print("base (no BE)")
row("SL16 TP60 H45", ev(16, 60, 45, 0, 0, 0))
print("\nbreak-even lock (arm after +X pips, lock +L)")
for sl, hold in [(16, 45), (12, 30)]:
    for be in [6, 8, 10, 12]:
        for lock in [0, 1]:
            row(f"SL{sl} H{hold} BE+{be} lock{lock}", ev(sl, 60, hold, be, lock, 0))
print("\ntrailing after arm (gap pips behind best)")
for sl, hold in [(16, 45), (12, 30)]:
    for be, gap in [(6, 6), (8, 8), (10, 8), (8, 5)]:
        row(f"SL{sl} H{hold} arm+{be} trail{gap}", ev(sl, 60, hold, be, 0, gap))
