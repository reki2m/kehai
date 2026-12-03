#!/usr/bin/env python3
"""Why does the USDJPY Donchian fade swing so hard?  Break the worst days/months down."""
from __future__ import annotations
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E

PAIR = "USDJPY"
SPEC = dict(N=40, atrMin=2.0, cool=5, ex=[0, 12], sl=16.0, tp=60.0, hold=45)
COST = 0.3  # conservative total cost per trade

d = E.load_pair(PAIR)
t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
pip = E.PIP[PAIR]
allowed = E.allowed_mask(t)
f = E.features(d, pip)
atr = f["atr"]
hour = (t % 86400) // 3600
hh = E._rolling_max(h, SPEC["N"]); ll = E._rolling_min(l, SPEC["N"])
ok = (atr + 1e-6 >= SPEC["atrMin"]) & ~np.isin(hour, SPEC["ex"])
idx, side = E.sig_from_masks(ok & (c < ll), ok & (c > hh), SPEC["cool"])
pnl, ei_, xi, sd, rs = E.simulate_full(o, h, l, c, t, allowed, idx, side, SPEC["sl"], SPEC["tp"], SPEC["hold"], pip, COST)
et = t[ei_]
sel = et >= 1640995200  # 2022+
pnl, ei_, xi, sd, rs, et = pnl[sel], ei_[sel], xi[sel], sd[sel], rs[sel], et[sel]
jst_day = (t[xi] + 9 * 3600) // 86400
mon = E.month_index(t)[xi]
atr_e = atr[ei_ - 1]

print(f"trades {len(pnl)}  total net {pnl.sum():.0f}p  ev {pnl.mean():.3f}  SL {np.mean(rs==0)*100:.0f}% TP {np.mean(rs==1)*100:.1f}% TIME {np.mean(rs==2)*100:.0f}%")
for name, code in [("SL", 0), ("TP", 1), ("TIME", 2)]:
    m = rs == code
    if m.sum(): print(f"  {name:4s} n={m.sum():5d} avg {pnl[m].mean():7.2f}p sum {pnl[m].sum():8.0f}p")

print("\n== EV by ATR(M1,14) at entry ==")
for lo, hi in [(2, 2.5), (2.5, 3), (3, 4), (4, 6), (6, 99)]:
    m = (atr_e >= lo) & (atr_e < hi)
    if m.sum() > 30:
        print(f"  ATR {lo}-{hi}: n={m.sum():5d} ev {pnl[m].mean():6.2f} sl% {np.mean(rs[m]==0)*100:3.0f} sum {pnl[m].sum():7.0f}")

# --- day table
days = np.unique(jst_day)
rows = []
for dd in days:
    m = jst_day == dd
    # UTC window of this JST day for market move
    t0 = dd * 86400 - 9 * 3600; t1 = t0 + 86400
    a = np.searchsorted(t, t0); b = np.searchsorted(t, t1)
    if b - a < 100: continue
    rng = (h[a:b].max() - l[a:b].min()) / pip
    mv = (c[b-1] - o[a]) / pip
    rows.append((dd, pnl[m].sum(), m.sum(), (rs[m]==0).sum(), rng, mv, atr_e[m].mean(), (sd[m]==1).sum()))
R = np.array(rows, dtype=float)
dnet, dn, dsl, drng, dmv, datr = R[:,1], R[:,2], R[:,3], R[:,4], R[:,5], R[:,6]
print("\n== worst 12 days ==  (date, net, n, SL, day range p, day move p, avgATR, buys)")
for k in np.argsort(dnet)[:12]:
    import datetime
    print(f"  {datetime.date.fromordinal(int(R[k,0])+719163)}  net {R[k,1]:7.1f}  n {R[k,2]:3.0f}  SL {R[k,3]:3.0f}  range {R[k,4]:5.0f}  move {R[k,5]:6.0f}  ATR {R[k,6]:4.1f}  buys {R[k,7]:3.0f}")
print("\ncorr(day net, day range) %.2f | corr(day net, |day move|) %.2f | corr(day net, avgATR) %.2f" % (
    np.corrcoef(dnet, drng)[0,1], np.corrcoef(dnet, np.abs(dmv))[0,1], np.corrcoef(dnet, datr)[0,1]))
for lo, hi in [(0,80),(80,120),(120,160),(160,220),(220,999)]:
    m=(drng>=lo)&(drng<hi)
    if m.sum()>5: print(f"  day range {lo}-{hi}p: days {m.sum():4d} mean net {dnet[m].mean():7.1f}  worst {dnet[m].min():7.1f}")
for lo, hi in [(0,40),(40,80),(80,130),(130,999)]:
    m=(np.abs(dmv)>=lo)&(np.abs(dmv)<hi)
    if m.sum()>5: print(f"  |day move| {lo}-{hi}p: days {m.sum():4d} mean net {dnet[m].mean():7.1f}  worst {dnet[m].min():7.1f}")

# --- consecutive same-day same-direction losses
print("\n== EV of the NEXT trade after k consecutive SL in the same JST day ==")
streak = np.zeros(len(pnl), int); cur = 0; lastday = -1
for k in range(len(pnl)):
    if jst_day[k] != lastday: cur = 0; lastday = jst_day[k]
    streak[k] = cur
    cur = cur + 1 if rs[k] == 0 else 0
for kk in range(0, 6):
    m = streak == kk if kk < 5 else streak >= 5
    if m.sum() > 20: print(f"  after {kk}{'+' if kk==5 else ''} straight SL: n={m.sum():5d} ev {pnl[m].mean():6.2f} sl% {np.mean(rs[m]==0)*100:3.0f}")

# --- months
mons = np.unique(mon)
print("\n== worst 8 months ==  (month, net, n, SL%, avg ATR)")
mrows=[]
for mm in mons:
    m = mon == mm
    mrows.append((mm, pnl[m].sum(), m.sum(), np.mean(rs[m]==0)*100, atr_e[m].mean()))
M=np.array(mrows)
for k in np.argsort(M[:,1])[:8]:
    y=1970+int(M[k,0])//12; mo=int(M[k,0])%12+1
    print(f"  {y}-{mo:02d}  net {M[k,1]:7.1f}  n {M[k,2]:4.0f}  SL {M[k,3]:3.0f}%  ATR {M[k,4]:4.1f}")
print(f"  all months: mean {M[:,1].mean():.1f} std {M[:,1].std():.1f}; corr(net, avgATR) {np.corrcoef(M[:,1],M[:,4])[0,1]:.2f}")
