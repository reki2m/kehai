#!/usr/bin/env python3
"""
Meta-labelling the USDJPY Donchian fade with strict walk-forward ML.

Candidates: loosened fade (ATR>=1.5, no hour exclusion, N40, cool 5) with the BE10/1 exit.
Target    : net pips after 0.3p cost.
Features  : causal only (ATR/regime, depth, RSI, multi-horizon returns, day structure,
            prior-day range position, prior 10-day trend, cluster count, hour/dow, side) and
            optionally other pairs' recent returns (EURUSD/EURJPY/AUDJPY/GBPJPY; 2022+).
Protocol  : for each test year Y train ONLY on trades that exited before Y-01-01.
            Selection threshold = fixed predicted-EV cut-offs (no tuning on the test year).

Run: python3 backtest/hf_meta_label.py [--cross]
"""
from __future__ import annotations

import argparse
import sys
import warnings
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor

warnings.filterwarnings("ignore")
sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--cross", action="store_true", help="add other pairs' returns (train from 2022)")
ap.add_argument("--atr", type=float, default=1.5)
args = ap.parse_args()

COST = 0.3
PAIR = "USDJPY"
d = E.load_pair(PAIR)
t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
pip = E.PIP[PAIR]
n_bars = len(t)
allowed = E.allowed_mask(t)
atr = E.features(d, pip)["atr"]
rsi = E.features(d, pip)["rsi"]
hour = ((t % 86400) // 3600).astype(np.int64)
dow = ((t // 86400 + 3) % 7).astype(np.int64)
mon_all = E.month_index(t)
a_safe = np.maximum(atr, 0.3)


def shift(x, k):
    out = np.full_like(x, np.nan)
    out[k:] = x[:-k]
    return out


# ---- features per bar -------------------------------------------------------------
F = {}
F["atr"] = atr
blk = 60
nb = n_bars // blk
bm = np.array([np.nanmedian(atr[i * blk:(i + 1) * blk]) for i in range(nb)])
atr_med = np.full(n_bars, np.nan)
for b in range(24, nb):
    atr_med[b * blk:(b + 1) * blk] = np.nanmedian(bm[b - 24:b])
F["atr_ratio"] = atr / atr_med
hh = E._rolling_max(h, 40)
ll = E._rolling_min(l, 40)
F["chan_w"] = (hh - ll) / pip / a_safe
F["rsi"] = rsi
for k in (1, 5, 15, 60, 240):
    F[f"r{k}"] = (c - shift(c, k)) / pip / a_safe
day = t // 86400
first = np.r_[True, day[1:] != day[:-1]]
day_open = np.empty(n_bars)
cur = o[0]
for i in range(n_bars):
    if first[i]:
        cur = o[i]
    day_open[i] = cur
F["day_move"] = (c - day_open) / pip
F["day_move_n"] = (c - day_open) / pip / a_safe
# prior UTC-day high/low position
db = np.r_[0, np.flatnonzero(day[1:] != day[:-1]) + 1, n_bars]
d_hi = np.array([h[db[i]:db[i + 1]].max() for i in range(len(db) - 1)])
d_lo = np.array([l[db[i]:db[i + 1]].min() for i in range(len(db) - 1)])
d_cl = np.array([c[db[i + 1] - 1] for i in range(len(db) - 1)])
bar_day = np.repeat(np.arange(len(db) - 1), np.diff(db))
pdh = np.full(n_bars, np.nan)
pdl = np.full(n_bars, np.nan)
ok_d = bar_day >= 1
pdh[ok_d] = d_hi[bar_day[ok_d] - 1]
pdl[ok_d] = d_lo[bar_day[ok_d] - 1]
F["pd_pos"] = (c - pdl) / np.maximum(pdh - pdl, pip)
F["pd_range"] = (pdh - pdl) / pip
tr10 = np.full(n_bars, np.nan)
ok10 = bar_day >= 11
tr10[ok10] = (d_cl[bar_day[ok10] - 1] - d_cl[bar_day[ok10] - 11]) / pip
F["trend10"] = tr10
F["hour"] = hour.astype(float)
F["dow"] = dow.astype(float)

# raw signal mask (for cluster count) and candidates
ok = (atr + 1e-6 >= args.atr)
sell_m = ok & (c > hh)
buy_m = ok & (c < ll)
raw = (sell_m | buy_m).astype(np.int32)
cs = np.cumsum(raw)
F["cluster60"] = np.r_[np.zeros(60), cs[60:] - cs[:-60]]

cross_names = []
if args.cross:
    for p in ["EURUSD", "EURJPY", "AUDJPY", "GBPJPY"]:
        dp = E.load_pair(p)
        tp, cp = dp["t"], dp["c"]
        pp = E.PIP[p]
        ap_ = np.maximum(E.features(dp, pp)["atr"], 0.3)
        j = np.searchsorted(tp, t, side="right") - 1
        j = np.clip(j, 0, len(tp) - 1)
        okj = (t - tp[j]) <= 120
        for k in (5, 15, 60):
            jk = np.clip(j - k, 0, len(tp) - 1)
            r = (cp[j] - cp[jk]) / pp / ap_[j]
            r[~okj] = np.nan
            F[f"{p}_r{k}"] = r
            cross_names.append(f"{p}_r{k}")

idx, side = E.sig_from_masks(buy_m, sell_m, 5)
pnl_g, ent, ext, sd, rs = E.simulate_be(o, h, l, c, t, allowed, idx, side, 16.0, 60.0, 45, pip, 0.0, 10.0, 1.0, 0.0)
sig_i = ent - 1
net = pnl_g - COST
xt = t[ext]
print(f"candidates {len(net)}  base ev {net.mean():.3f}  (2020-26)")

names = list(F.keys())
signed_names = {"r1", "r5", "r15", "r60", "r240", "day_move", "day_move_n", "trend10", "pd_pos"} | set(cross_names)
cols = []
colnames = []
for nme in names:
    v = F[nme][sig_i].astype(float)
    if nme in signed_names:
        if nme == "pd_pos":
            v = np.where(sd == 1, v, 1.0 - v)  # position in prior-day range from the trade's view
        else:
            v = v * sd  # positive = already moved in the trade direction
    cols.append(v)
    colnames.append(("s_" if nme in signed_names else "") + nme)
cols.append(sd.astype(float))
colnames.append("side")
X = np.column_stack(cols)
y = np.clip(net, -20, 40)

yr = np.array([1970 + int(m) // 12 for m in mon_all[ext]])
mo = mon_all[ext]
test_years = [2024, 2025, 2026] if args.cross else [2022, 2023, 2024, 2025, 2026]
THRS = [0.0, 0.3, 0.6, 1.0]

print(f"\nwalk-forward test years {test_years}  features {len(colnames)}  cross={args.cross}")
agg = {thr: [] for thr in THRS}
agg_idx = {thr: [] for thr in THRS}
base_sel = []
for Y in test_years:
    train = yr < Y
    if args.cross:
        train &= yr >= 2022
    test = yr == Y
    if train.sum() < 3000 or test.sum() < 300:
        continue
    m = HistGradientBoostingRegressor(max_depth=3, learning_rate=0.05, max_iter=150, min_samples_leaf=300, l2_regularization=2.0, random_state=0)
    m.fit(X[train], y[train])
    pr = m.predict(X[test])
    base_sel.append(np.where(test)[0])
    line = f"{Y}: train n={int(train.sum())} test n={int(test.sum())} base ev {net[test].mean():5.2f} | "
    for thr in THRS:
        sel = pr >= thr
        agg[thr].append(np.where(test)[0][sel])
        line += f"thr{thr}: n={int(sel.sum()):4d} ev {net[test][sel].mean() if sel.sum() else 0:5.2f}  "
    print(line)

M0, M1 = E.M_2022_01, E.M_END


def monthly(sel_idx):
    sel_idx = np.concatenate(sel_idx)
    return np.bincount(mo[sel_idx] - M0, weights=net[sel_idx], minlength=M1 - M0 + 1), len(sel_idx)


def report(label, idxs):
    arr, n = monthly(idxs)
    first_m = min(mo[np.concatenate(idxs)]) - M0
    arr = arr[first_m:]
    cum = np.cumsum(arr)
    dd = (np.maximum.accumulate(cum) - cum).max()
    print(f"{label:22s} months {len(arr):2d} mean {arr.mean():6.1f} std {arr.std():5.0f} SR {arr.mean()/max(arr.std(),1e-9):5.2f} worstM {arr.min():5.0f} maxDD(m) {dd:5.0f} m+ {(arr>0).mean()*100:3.0f}% trades/mo {n/len(arr):5.0f}")


print("\n== stitched out-of-sample monthly stats ==")
report("baseline (all cands)", base_sel)
for thr in THRS:
    report(f"ML thr>={thr}", agg[thr])

# importance on the last fold (permutation, tiny sample for speed)
from sklearn.inspection import permutation_importance  # noqa: E402

last = test_years[-1]
tr_mask = (yr < last) & ((yr >= 2022) if args.cross else True)
te_mask = yr == last
mm = HistGradientBoostingRegressor(max_depth=3, learning_rate=0.05, max_iter=150, min_samples_leaf=300, l2_regularization=2.0, random_state=0).fit(X[tr_mask], y[tr_mask])
pi = permutation_importance(mm, X[te_mask][:3000], y[te_mask][:3000], n_repeats=3, random_state=0)
order = np.argsort(-pi.importances_mean)[:8]
print("\ntop features (permutation, last fold):", ", ".join(f"{colnames[i]}:{pi.importances_mean[i]:.3f}" for i in order))
