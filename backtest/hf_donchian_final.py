#!/usr/bin/env python3
"""
Final USDJPY Donchian-fade spec: stats table + parity fixture for the TS port.

SPEC (lab shadow — locked via hf_optimal_lock2 holdout protocol):
  signal : close beyond the prior N=70 bars' high/low -> fade (BUY below low, SELL above high)
  filter : ATR14(M1) >= 3.0 pips, cooldown 40 bars, skip UTC 00/01/12, GMO principal hours (UTC 0-18)
  exit   : SL 12 / TP 40 / hold 30 bars (time exit at close), one position at a time
           break-even lock: after +10p favourable (bar high/low), stop -> entry +1p (from the NEXT bar)
  cost   : GMO USDJPY 0.2p spread
  holdout 2025-01..2026-11: ≈ +96p/mo, worst ≈ −37p, ≈5.0 trades/day

Run: python3 backtest/hf_donchian_final.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E  # noqa: E402

PAIR = "USDJPY"
SPEC = dict(N=70, atrMin=3.0, cool=40, excludeUtcHours=[0, 1, 12], sl=12.0, tp=40.0, hold=30, beTrig=10.0, beLock=1.0)

d = E.load_pair(PAIR)
t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
pip = E.PIP[PAIR]
allowed = E.allowed_mask(t)
mon = E.month_index(t)
f = E.features(d, pip)
hour = (t % 86400) // 3600
hh = E._rolling_max(h, SPEC["N"])
ll = E._rolling_min(l, SPEC["N"])
ok = (f["atr"] + 1e-6 >= SPEC["atrMin"]) & ~np.isin(hour, SPEC["excludeUtcHours"])
sell = ok & (c > hh)
buy = ok & (c < ll)
idx, side = E.sig_from_masks(buy, sell, SPEC["cool"])

M0 = (2020 - 1970) * 12


def run(extra):
    pnl_, _e, xi_, _s, _r = E.simulate_be(
        o, h, l, c, t, allowed, idx, side, SPEC["sl"], SPEC["tp"], SPEC["hold"], pip,
        E.SPREAD[PAIR] + extra, SPEC["beTrig"], SPEC["beLock"], 0.0,
    )
    return pnl_, xi_


print("== cost sensitivity (monthly net, 2022-2026 / by year) ==")
for extra in [0.0, 0.1, 0.2, 0.3]:
    pnl, ei = run(extra)
    row = []
    for y in range(2020, 2027):
        lo = (y - 1970) * 12
        hi = lo + 11 if y < 2026 else E.M_END
        net, n = E.monthly(pnl, ei, mon, lo, hi)
        row.append(f"{y}:{net.mean():6.1f}")
    net_all, n_all = E.monthly(pnl, ei, mon, (2022 - 1970) * 12, E.M_END)
    print(
        f"spread {E.SPREAD[PAIR]+extra:.1f}p/trade: 2022-26 {net_all.mean():6.1f}p/mo "
        f"({(net_all>0).mean()*100:3.0f}% months+, worst {net_all.min():6.0f}) | " + " ".join(row)
    )

pnl, ei = run(0.1)
print("\n== risk at total cost 0.3p (2022-2026) ==")
days = (t[ei] // 86400)
sel = t[ei] >= 1640995200  # 2022-01-01
dn = {}
for p_, dday in zip(pnl[sel], days[sel]):
    dn[dday] = dn.get(dday, 0.0) + p_
vals = np.array(list(dn.values()))
print(f"trading days {len(vals)}, mean/day {vals.mean():.2f}p, worst day {vals.min():.1f}p, best {vals.max():.1f}p, days<-30p: {(vals<-30).sum()}")
cum = np.cumsum(pnl[sel])
dd = (np.maximum.accumulate(cum) - cum).max()
print(f"trades {sel.sum()}  win {np.mean(pnl[sel]>0)*100:.1f}%  ev {pnl[sel].mean():.3f}p  max drawdown {dd:.0f}p")
print(f"trades/day (per active day) {sel.sum()/len(vals):.1f}")

# per-month listing 2025-01 .. 2026-11 (monthly net at cost 0.3)
net, n = E.monthly(pnl, ei, mon, E.M_2025_01, E.M_END)
print("\nmonthly net 2025-01..2026-11 (cost 0.3p):", " ".join(f"{x:.0f}" for x in net))

# --- parity fixture for the TS port: all trades whose entry bar lies in 2026-09
pnl0, ei0 = run(0.0)
# re-simulate to also capture entry index; mirror hf_engine.simulate semantics in python
trades = []
busy = -1
n_bars = len(o)
for k in range(len(idx)):
    si = int(idx[k])
    if si <= busy or si + 1 >= n_bars or not allowed[si]:
        continue
    sd = int(side[k])
    entry = float(o[si + 1])
    stop = entry - sd * SPEC["sl"] * pip
    target = entry + sd * SPEC["tp"] * pip
    last = min(n_bars - 1, si + 1 + SPEC["hold"])
    out_px, exit_i, reason = float(c[last]), last, "TIME"
    best = entry
    for j in range(si + 1, last + 1):
        if j > si + 1 and t[j] - t[j - 1] > 600:
            out_px, exit_i, reason = float(c[j - 1]), j - 1, "GAP"
            break
        if sd == 1:
            if l[j] <= stop:
                out_px, exit_i, reason = stop, j, "SL"
                break
            if h[j] >= target:
                out_px, exit_i, reason = target, j, "TP"
                break
            best = max(best, h[j])
        else:
            if h[j] >= stop:
                out_px, exit_i, reason = stop, j, "SL"
                break
            if l[j] <= target:
                out_px, exit_i, reason = target, j, "TP"
                break
            best = min(best, l[j])
        if SPEC["beTrig"] > 0 and sd * (best - entry) / pip >= SPEC["beTrig"]:
            lock = entry + sd * SPEC["beLock"] * pip
            stop = max(stop, lock) if sd == 1 else min(stop, lock)
    busy = exit_i
    mt = int(mon[si + 1])
    if mt == (2026 - 1970) * 12 + 8:  # 2026-09
        trades.append(
            dict(
                signalTime=int(t[si]),
                side="BUY" if sd == 1 else "SELL",
                entryTime=int(t[si + 1]),
                entry=entry,
                exitTime=int(t[exit_i]),
                exit=out_px,
                reason=reason,
                pnlGross=round(sd * (out_px - entry) / pip, 3),
            )
        )
fx = Path(__file__).parent / "out" / "hf_parity_donchian_2026sep.json"
fx.write_text(json.dumps(dict(spec=SPEC, month="2026-09", trades=trades), indent=1))
print(f"\nparity fixture: {len(trades)} trades -> {fx.name}")
