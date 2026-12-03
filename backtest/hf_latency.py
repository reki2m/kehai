#!/usr/bin/env python3
"""Entry-delay sensitivity of the final USDJPY Donchian fade (manual execution realism)."""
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
idx0, side0 = E.sig_from_masks(ok & (c < ll), ok & (c > hh), 5)
START = 1640995200
print("entry delay (bars after the signal bar's next open) — stop/TP/BE/hold measured from the delayed entry")
for delay in (0, 1, 2, 3, 5, 10):
    idx = np.minimum(idx0 + delay, len(t) - 2)
    pnl, ei, xi, sd, rs = E.simulate_be(o,h,l,c,t,allowed,idx,side0,16.0,60.0,45,pip,COST,10.0,1.0,0.0)
    s = t[ei] >= START
    pnl, xi = pnl[s], xi[s]
    net = np.bincount(mon_all[xi]-E.M_2022_01, weights=pnl, minlength=E.M_END-E.M_2022_01+1)
    cum = np.cumsum(pnl); mdd = (np.maximum.accumulate(cum)-cum).max()
    print(f"  delay {delay:2d} min: mean {net.mean():6.1f}/mo  ev/trade {pnl.mean():5.2f}  worstM {net.min():5.0f}  maxDD {mdd:5.0f}  m+ {(net>0).mean()*100:3.0f}% | tr {net[:36].mean():6.1f} ho {net[36:].mean():6.1f}")
