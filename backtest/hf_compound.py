#!/usr/bin/env python3
"""Compound simulation: 10 lots per 1,000,000 JPY of (simulated) balance, recomputed monthly.

Run: python3 backtest/hf_compound.py [--cost 0.2] [--cap 96] [--ruin 0.2]
"""
from __future__ import annotations
import argparse, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E

ap = argparse.ArgumentParser()
ap.add_argument("--cost", type=float, default=0.2, help="total cost per trade (pips)")
ap.add_argument("--cap", type=float, default=96, help="day loss cap (pips)")
ap.add_argument("--ruin", type=float, default=0.2, help="stop if balance < this x start")
ap.add_argument("--start", type=float, default=1_000_000)
ap.add_argument("--lot-per-m", type=float, default=10, help="lots per 1,000,000 JPY balance")
args = ap.parse_args()

PAIR = "USDJPY"
d = E.load_pair(PAIR)
t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
pip = E.PIP[PAIR]; allowed = E.allowed_mask(t); atr = E.features(d, pip)["atr"]
hour = (t % 86400) // 3600; mon_all = E.month_index(t)
hh = E._rolling_max(h, 40); ll = E._rolling_min(l, 40)
ok = (atr + 1e-6 >= 2.0) & ~np.isin(hour, [0, 12])
idx, side = E.sig_from_masks(ok & (c < ll), ok & (c > hh), 5)
pnl, ei, xi, sd, rs = E.simulate_be(o, h, l, c, t, allowed, idx, side, 16.0, 60.0, 45, pip, args.cost, 10.0, 1.0, 0.0)
s = t[ei] >= 1640995200
pnl, xi = pnl[s], xi[s]
mon = mon_all[xi]; jday = (t[xi] + 9 * 3600) // 86400
M0, M1 = E.M_2022_01, E.M_END; NM = M1 - M0 + 1
ym = np.array([1970 + int(m)//12 + (int(m)%12+1)/100 for m in mon])

balance = args.start
month_end = np.full(NM, np.nan)
ruined_at = None
cur_m, day_key, day_net = None, None, 0.0
for k in range(len(pnl)):
    m = int(mon[k] - M0)
    if m != cur_m:
        if cur_m is not None:
            for k_ in range(cur_m, m):
                month_end[k_] = balance
        cur_m = m
    if jday[k] != day_key:
        day_key, day_net = jday[k], 0.0
    if day_net <= -args.cap:
        continue
    lots = max(1, int(balance // 1_000_000 * args.lot_per_m))
    balance += pnl[k] * 100 * lots  # 1 pip x 1 lot = 100 JPY
    day_net += pnl[k]
    if balance < args.start * args.ruin and ruined_at is None:
        ruined_at = ym[k]
        break
if cur_m is not None:
    for k_ in range(cur_m, NM):
        month_end[k_] = balance
month_end = np.where(np.isnan(month_end), args.start, month_end)
cum0 = np.r_[args.start, month_end[:-1]]
rets = month_end / np.maximum(cum0, 1) - 1
cum = np.r_[args.start, month_end]
peak = np.maximum.accumulate(cum)
dd = (peak - cum).max()
print(f"cost {args.cost}p/trade · day cap -{args.cap}p · {args.lot_per_m:g} lots per 1M (monthly repricing), start {args.start:,.0f}")
print(f"end balance {month_end[-1]:,.0f}  total return {(month_end[-1]/args.start-1)*100:+.1f}%")
print(f"monthly return: mean {rets.mean()*100:+.1f}%  median {np.median(rets)*100:+.1f}%  worst {rets.min()*100:.1f}%  best {rets.max()*100:+.1f}%  months+ {(rets>0).mean()*100:.0f}%")
print(f"max drawdown {dd:,.0f} JPY ({dd/args.start*100:.1f}% of start)   ruined_at: {ruined_at if ruined_at else 'no'}")
print("years: " + "  ".join(f"{y} {month_end[min((y-2022)*12+11, NM-1)]/args.start*100-100:+.0f}%" for y in (2022,2023,2024,2025,2026)))
print("monthly ret % (2022-01..2026-11):")
for i in range(0, NM, 12):
    print("  " + " ".join(f"{x*100:+.0f}" for x in rets[i:i+12]))
