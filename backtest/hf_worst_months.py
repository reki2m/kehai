#!/usr/bin/env python3
"""
Worst-month anatomy for the final USDJPY Donchian fade (BE10/1, SL16, TP60, H45, cost 0.3p)
and ex-ante regime / health switches judged out of sample.

Run: python3 backtest/hf_worst_months.py
"""
from __future__ import annotations

import datetime
import sys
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
idx, side = E.sig_from_masks(ok & (c < ll), ok & (c > hh), 5)
pnl, ei, xi, sd, rs = E.simulate_be(o, h, l, c, t, allowed, idx, side, 16.0, 60.0, 45, pip, COST, 10.0, 1.0, 0.0)
sel = t[ei] >= 1640995200
pnl, ei, xi, sd, rs = pnl[sel], ei[sel], xi[sel], sd[sel], rs[sel]
jday = (t[xi] + 9 * 3600) // 86400
mon = mon_all[xi]
M0, M1 = E.M_2022_01, E.M_END
months = np.arange(M0, M1 + 1)


def mlabel(m):
    return f"{1970 + m // 12}-{m % 12 + 1:02d}"


# ------------------------------------------------------------ market context per month
def month_ctx(m):
    a = np.searchsorted(mon_all, m, "left")
    b = np.searchsorted(mon_all, m, "right")
    if b - a < 1000:
        return None
    seg_c = c[a:b]
    mv = (seg_c[-1] - o[a]) / pip
    rng = (h[a:b].max() - l[a:b].min()) / pip
    # daily efficiency = |net move| / sum of daily ranges  (trend vs chop)
    days = (t[a:b] + 9 * 3600) // 86400
    dr = 0.0
    for dd in np.unique(days):
        k = days == dd
        dr += (h[a:b][k].max() - l[a:b][k].min()) / pip
    return dict(move=mv, range=rng, eff=abs(mv) / max(dr, 1), dayrange=dr / len(np.unique(days)), atr=float(np.nanmean(atr[a:b])))


rows = []
for m in months:
    k = mon == m
    if k.sum() < 20:
        continue
    ctx = month_ctx(m)
    if not ctx:
        continue
    buy = (sd == 1) & k
    sell = (sd == -1) & k
    rows.append(
        dict(
            m=m, net=pnl[k].sum(), n=int(k.sum()),
            sl=np.mean(rs[k] == 0) * 100, tp=np.mean(rs[k] == 1) * 100,
            buy=pnl[buy].sum(), sell=pnl[sell].sum(), nbuy=int(buy.sum()), nsell=int(sell.sum()),
            worstd=min(pnl[(jday == dd) & k].sum() for dd in np.unique(jday[k])),
            **ctx,
        )
    )

print("== worst 8 months (BE10/1, cost 0.3) ==")
print("month    net   n  SL%  | BUY net/n    SELL net/n | day-worst | mkt move  eff  dayrange ATR")
for r in sorted(rows, key=lambda r: r["net"])[:8]:
    print(
        f"{mlabel(r['m'])} {r['net']:6.0f} {r['n']:4d} {r['sl']:3.0f} | {r['buy']:6.0f}/{r['nbuy']:3d} {r['sell']:7.0f}/{r['nsell']:3d} | {r['worstd']:6.0f}   | {r['move']:6.0f} {r['eff']:5.2f} {r['dayrange']:6.0f} {r['atr']:4.1f}"
    )
print("\n== best 6 months ==")
for r in sorted(rows, key=lambda r: -r["net"])[:6]:
    print(
        f"{mlabel(r['m'])} {r['net']:6.0f} {r['n']:4d} {r['sl']:3.0f} | {r['buy']:6.0f}/{r['nbuy']:3d} {r['sell']:7.0f}/{r['nsell']:3d} | {r['worstd']:6.0f}   | {r['move']:6.0f} {r['eff']:5.2f} {r['dayrange']:6.0f} {r['atr']:4.1f}"
    )

net = np.array([r["net"] for r in rows])
for key in ["eff", "dayrange", "atr", "n"]:
    v = np.array([r[key] for r in rows])
    print(f"corr(month net, {key}) = {np.corrcoef(net, v)[0,1]:.2f}")
mv = np.array([r["move"] for r in rows])
print(f"corr(month net, |move|) = {np.corrcoef(net, np.abs(mv))[0,1]:.2f}")
# side vs market direction: fading with the trend loses
up = mv > 60
dn = mv < -60
sellnet = np.array([r["sell"] for r in rows])
buynet = np.array([r["buy"] for r in rows])
print(f"months with USDJPY up >60p: n={up.sum()}  avg SELL-fade net {sellnet[up].mean():.0f}  avg BUY-fade net {buynet[up].mean():.0f}")
print(f"months with USDJPY down >60p: n={dn.sum()}  avg SELL-fade net {sellnet[dn].mean():.0f}  avg BUY-fade net {buynet[dn].mean():.0f}")
flat = ~(up | dn)
print(f"flat months: n={flat.sum()}  avg net {net[flat].mean():.0f}   trending months avg net {net[~flat].mean():.0f}")

# --------------------------------------------------------- ex-ante switches (out of sample)
# daily table
ud = np.unique(jday)
dnet = np.array([pnl[jday == x].sum() for x in ud])
dn_n = np.array([(jday == x).sum() for x in ud])
dmon = np.array([mon[jday == x][0] for x in ud])
# trailing realized (shadow) performance known BEFORE the day
def trailing(arr, k):
    out = np.zeros(len(arr))
    for i in range(len(arr)):
        out[i] = arr[max(0, i - k):i].sum()
    return out


def run_switch(kind, k, thr):
    """Skip a day when its prior-k-day shadow net < -thr (health breaker)."""
    tr = trailing(dnet, k)
    if kind == "health":
        take = ~(tr < -thr)
    elif kind == "health_ratchet":
        # pause after breaching, resume after the shadow recovers (5-day net > 0)
        take = np.ones(len(ud), bool)
        paused = False
        rec = trailing(dnet, 5)
        for i in range(len(ud)):
            if not paused and tr[i] < -thr:
                paused = True
            elif paused and rec[i] > 0:
                paused = False
            take[i] = not paused
    else:
        take = np.ones(len(ud), bool)
    net_m = np.zeros(M1 - M0 + 1)
    for i in range(len(ud)):
        if take[i]:
            net_m[dmon[i] - M0] += dnet[i]
    cum = np.cumsum(np.where(take, dnet, 0.0))
    dd = (np.maximum.accumulate(cum) - cum).max()
    return net_m, dd, take.mean()


print("\n== ex-ante health breaker (skip while prior-k-day shadow net < -thr)  [train=2022-24 | hold=2025-26] ==")
base, bdd, _ = run_switch("none", 0, 0)
print(f"{'base':26s} mean {base.mean():6.1f} worstM {base.min():5.0f} maxDD {bdd:5.0f} | tr {base[:36].mean():6.1f} ho {base[36:].mean():6.1f}")
for kind in ["health", "health_ratchet"]:
    for k in [5, 10, 20]:
        for thr in [100, 150, 250]:
            nm, dd, tk = run_switch(kind, k, thr)
            print(
                f"{kind+' k'+str(k)+' thr'+str(thr):26s} mean {nm.mean():6.1f} worstM {nm.min():5.0f} maxDD {dd:5.0f} | tr {nm[:36].mean():6.1f} ho {nm[36:].mean():6.1f} | days taken {tk*100:3.0f}%"
            )

# --------------------------------------------------------- ex-ante market regime: trailing-day trend
dopen = {}
dclose = {}
dhigh = {}
dlow = {}
days_all = (t + 9 * 3600) // 86400
bounds = np.r_[0, np.flatnonzero(days_all[1:] != days_all[:-1]) + 1, len(t)]
dd_arr = np.array([days_all[bounds[i]] for i in range(len(bounds) - 1)])
d_close = np.array([c[bounds[i + 1] - 1] for i in range(len(bounds) - 1)])
d_open = np.array([o[bounds[i]] for i in range(len(bounds) - 1)])
d_hi = np.array([h[bounds[i]:bounds[i + 1]].max() for i in range(len(bounds) - 1)])
d_lo = np.array([l[bounds[i]:bounds[i + 1]].min() for i in range(len(bounds) - 1)])
pos = {int(x): i for i, x in enumerate(dd_arr)}

def trend_eff(day, k):
    i = pos.get(int(day))
    if i is None or i < k:
        return np.nan
    mv_ = (d_close[i - 1] - d_open[i - k]) / pip
    rngsum = ((d_hi[i - k:i] - d_lo[i - k:i]) / pip).sum()
    return abs(mv_) / max(rngsum, 1)

print("\n== ex-ante market regime: skip days whose prior-k-day trend efficiency > thr ==")
for k in [5, 10, 20]:
    te = np.array([trend_eff(x, k) for x in ud])
    for thr in [0.25, 0.35, 0.5]:
        take = ~(te > thr)
        net_m = np.zeros(M1 - M0 + 1)
        for i in range(len(ud)):
            if take[i]:
                net_m[dmon[i] - M0] += dnet[i]
        cum = np.cumsum(np.where(take, dnet, 0.0))
        dd = (np.maximum.accumulate(cum) - cum).max()
        print(f"trend_eff k{k:<2d} > {thr:4.2f}      mean {net_m.mean():6.1f} worstM {net_m.min():5.0f} maxDD {dd:5.0f} | tr {net_m[:36].mean():6.1f} ho {net_m[36:].mean():6.1f} | days taken {take.mean()*100:3.0f}%")
