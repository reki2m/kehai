#!/usr/bin/env python3
"""Limit-entry execution test for the final USDJPY Donchian fade (conservative ask-side fill)."""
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

def run(off, wait, pad):
    if off is None:
        pnl, ei, xi, sd, rs = E.simulate_be(o,h,l,c,t,allowed,idx,side,16.0,60.0,45,pip,COST,10.0,1.0,0.0)
    else:
        pnl, ei, xi = E.simulate_limit(o,h,l,c,t,allowed,idx,side,16.0,60.0,45,pip,COST,10.0,1.0,float(off),int(wait),float(pad))
    s = t[ei] >= START
    pnl, xi = pnl[s], xi[s]
    net = np.bincount(mon_all[xi]-E.M_2022_01, weights=pnl, minlength=E.M_END-E.M_2022_01+1)
    cum = np.cumsum(pnl); mdd = (np.maximum.accumulate(cum)-cum).max()
    return net, mdd, len(pnl), pnl.mean()

print("market entry (next open):")
net, mdd, n, ev = run(None, 0, 0)
print(f"  mean {net.mean():6.1f} std {net.std():4.0f} SR {net.mean()/net.std():4.2f} worstM {net.min():5.0f} maxDD {mdd:5.0f} n/mo {n/59:5.0f} ev/trade {ev:5.2f} | tr {net[:36].mean():6.1f} ho {net[36:].mean():6.1f}")
print("limit at (signal close -/+ off), fill needs ask-side pad = 0.3p:")
for wait in (3, 10):
    for off in (0, 1, 2, 3, 5):
        net, mdd, n, ev = run(off, wait, 0.3)
        print(f"  wait{wait:2d} off{off}: mean {net.mean():6.1f} std {net.std():4.0f} SR {net.mean()/net.std():4.2f} worstM {net.min():5.0f} maxDD {mdd:5.0f} n/mo {n/59:5.0f} ev/trade {ev:5.2f} | tr {net[:36].mean():6.1f} ho {net[36:].mean():6.1f}")
