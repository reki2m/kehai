#!/usr/bin/env python3
"""
Walk-forward analysis of hf_donchian_refine.npz.

Scheme 1: pick on 2020-2024, test 2025-2026.
Scheme 2: pick on 2020-2022, test 2023-2026.
Reports yearly stability, trades/day, and the parameter plateau.
"""
from __future__ import annotations

import ast
import sys
from pathlib import Path

import numpy as np

FN = sys.argv[1] if len(sys.argv) > 1 else "hf_donchian_refine.npz"
z = np.load(Path(__file__).parent / "out" / FN, allow_pickle=False)
nets = z["nets"].astype(np.float64)
cnts = z["cnts"].astype(np.float64)
params = [ast.literal_eval(s) for s in z["params"]]
extra = float(z["extra"])
M0 = int(z["m0"])
NM = nets.shape[1]
Y = {y: slice((y - 2020) * 12, min(NM, (y - 2020) * 12 + 12)) for y in range(2020, 2027)}


def yearly_means(net):
    return np.stack([net[:, s].mean(axis=1) for s in Y.values()], axis=1)  # (cfg, years)


YM = yearly_means(nets)
TPD = lambda sl: cnts[:, sl].sum(axis=1) / (nets[:, sl].shape[1] * 21.0)


def score(train_years):
    cols = [list(Y).index(y) for y in train_years]
    ym = YM[:, cols]
    pos = np.mean(np.concatenate([nets[:, Y[y]] for y in train_years], axis=1) > 0, axis=1)
    sc = ym.min(axis=1) * 0.5 + ym.mean(axis=1) * 0.5
    sc = np.where(pos >= 0.55, sc, -1e9)
    return sc


def show(i, tag=""):
    p = params[i]
    ys = " ".join(f"{y}:{YM[i, k]:6.0f}" for k, y in enumerate(Y))
    print(
        f"{tag}N{p['N']:<3d} atr{p['atr_min']:<3} cool{p['cool']:<2d} depth{p['depth']:<3} rsi{p['rsi']:<2d} {p['hours']:6s} "
        f"SL{p['sl']:<2d} TP{p['tp']:<2d} H{p['hold']:<2d} | tpd {TPD(slice(0, NM))[i]:5.1f} | {ys}"
    )


print(f"extra cost +{extra}p/trade (total {0.2+extra:.1f}p/trade) · configs {len(params)}")

for name, tr_years, te_years in [
    ("SCHEME 1  pick 2020-24 -> test 2025-26", [2020, 2021, 2022, 2023, 2024], [2025, 2026]),
    ("SCHEME 2  pick 2020-22 -> test 2023-26", [2020, 2021, 2022], [2023, 2024, 2025, 2026]),
]:
    sc = score(tr_years)
    order = np.argsort(-sc)[:12]
    print(f"\n=== {name} ===")
    tr_cols = np.concatenate([np.arange(Y[y].start, Y[y].stop) for y in tr_years])
    te_cols = np.concatenate([np.arange(Y[y].start, Y[y].stop) for y in te_years])
    for i in order:
        trm = nets[i, tr_cols].mean()
        tem = nets[i, te_cols].mean()
        tepos = (nets[i, te_cols] > 0).mean() * 100
        show(i)
        print(f"        pick-window {trm:6.1f}p/mo  ->  test {tem:6.1f}p/mo ({tepos:3.0f}% months+)")
    # honest aggregate: how do ALL configs that passed the pick filter do out of sample?
    passed = np.flatnonzero(sc > -1e8)
    ts = nets[np.ix_(passed, te_cols)].mean(axis=1)
    print(
        f"  passed filter: {len(passed)} configs; out-of-sample mean {ts.mean():.1f}p/mo, "
        f"{(ts>0).mean()*100:.0f}% positive, top-decile pick-score OOS {ts[np.argsort(-sc[passed])[:max(1,len(passed)//10)]].mean():.1f}"
    )

print("\n=== Plateau: mean monthly (all 83 mo) by N x hold at depth0.7, atr1.6, cool5, rsi0, no0_12, SL16 TP40 ===")
print("      " + " ".join(f"H{h:<4d}" for h in [20, 30, 45, 60]))
for N in [30, 40, 50, 60, 80]:
    row = []
    for hold in [20, 30, 45, 60]:
        idx = [
            i for i, p in enumerate(params)
            if p["N"] == N and p["hold"] == hold and p["depth"] == 0.7 and p["atr_min"] == 1.6
            and p["cool"] == 5 and p["rsi"] == 0 and p["hours"] == "no0_12" and p["sl"] == 16 and p["tp"] == 40
        ]
        row.append(f"{nets[idx[0]].mean():5.0f}" if idx else "  n/a")
    print(f"N{N:<4d} " + " ".join(row))
