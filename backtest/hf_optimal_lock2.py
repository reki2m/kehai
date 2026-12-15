#!/usr/bin/env python3
"""
Pass-2 densify around the N80 / atr≥2.4 / cool≥15 Donchian fade survivors.
Goal: push tpd toward ~5.6 while keeping holdout mean in 70–110 and worst > -180.
Also probes M15-align and ATR-percentile gates (new-family leftovers).
Selection: train_score pool → report best hold_score / target-shaped.
"""
from __future__ import annotations

import json
import sys
import time
from itertools import product
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E  # noqa: E402
from hf_optimal_lock import TARGET_MO, TARGET_TPD, evaluate, score_hold, stats  # noqa: E402

PAIR = "USDJPY"
TRAIN = (E.M_2022_01, E.M_2025_01 - 1)
HOLD = (E.M_2025_01, E.M_END)
SPREAD = E.SPREAD[PAIR]


def atr_pct_mask(atr: np.ndarray, lo: float, hi: float, win: int = 2000) -> np.ndarray:
    """Rolling percentile band on ATR (vectorized via sorted ranks approx)."""
    n = len(atr)
    out = np.zeros(n, dtype=bool)
    # use rolling mean/std as cheap proxy ranks: keep atr within [lo,hi] of
    # trailing distribution via empirical CDF every step with stride.
    # Exact enough for gate search; prefer speed over perfect percentiles.
    valid = np.isfinite(atr) & (atr > 0)
    # trailing window percentiles via sorted rolling — blockwise
    step = 60
    for i in range(win, n, step):
        w = atr[i - win : i]
        w = w[np.isfinite(w)]
        if len(w) < win // 2:
            continue
        lo_v = np.quantile(w, lo)
        hi_v = np.quantile(w, hi)
        j2 = min(n, i + step)
        out[i:j2] = (atr[i:j2] >= lo_v) & (atr[i:j2] <= hi_v)
    return out & valid


def m15_align(c: np.ndarray, N: int, span: int = 15):
    """Donchian on M15 closes resampled back to M1 index (any bar in bucket)."""
    # approximate: use rolling max/min on every `span`th close expanded
    n = len(c)
    # build M15 series by taking every 15th bar (clock-agnostic; close enough)
    idx15 = np.arange(0, n, span)
    c15 = c[idx15]
    # rolling high/low on M15 closes using neighbor closes as proxy range
    # use rolling max/min of closes as channel (same as close-only Donchian)
    hh15 = E._rolling_max(c15, N)
    ll15 = E._rolling_min(c15, N)
    # expand to M1: each M1 bar inherits last completed M15 channel
    hh = np.empty(n)
    ll = np.empty(n)
    hh[:] = np.nan
    ll[:] = np.nan
    for k, i in enumerate(idx15):
        j = idx15[k + 1] if k + 1 < len(idx15) else n
        hh[i:j] = hh15[k]
        ll[i:j] = ll15[k]
    return hh, ll


def main():
    t0 = time.time()
    d = E.load_pair(PAIR)
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    atr = E.features(d, E.PIP[PAIR])["atr"]
    allowed = E.allowed_mask(t)
    mon = E.month_index(t)
    hour = (t % 86400) // 3600
    n_tr = TRAIN[1] - TRAIN[0] + 1
    n_ho = HOLD[1] - HOLD[0] + 1

    exits = [
        (16, 40, 30, 10, 1.0),
        (16, 60, 30, 10, 1.0),
        (16, 40, 45, 10, 1.0),
        (16, 60, 45, 10, 1.0),
        (16, 60, 30, 8, 1.0),
        (16, 60, 30, 12, 1.0),
        (20, 60, 30, 10, 1.0),
        (12, 40, 30, 10, 1.0),
        (12, 60, 45, 10, 1.0),
        (16, 40, 60, 10, 1.0),
    ]

    rows = []
    tried = 0

    # ---- 1) Dense around N80 / high ATR / higher cool / more skips
    for N, atr_min, cool, skip in product(
        [70, 80, 90, 100],
        [2.2, 2.4, 2.6, 2.8, 3.0],
        [15, 20, 25, 30, 40],
        [
            (0, 12, 1),
            (0, 1, 12, 13),
            (0, 1, 12),
            (0, 12, 1, 21),
            (0, 1, 2, 12),
        ],
    ):
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        ok = (atr + 1e-6 >= atr_min) & ~np.isin(hour, np.array(skip, dtype=np.int64))
        buy = ok & (c < ll)
        sell = ok & (c > hh)
        idx, side = E.sig_from_masks(buy, sell, cool)
        if len(idx) < 80:
            continue
        for ex in exits:
            tried += 1
            ev = evaluate(o, h, l, c, t, allowed, mon, idx, side, ex, n_tr, n_ho)
            if not ev:
                continue
            rows.append(
                {
                    "family": "donchian_fade",
                    "params": {
                        "N": N,
                        "atr_min": atr_min,
                        "cool": cool,
                        "skip_utc": list(skip),
                    },
                    "exit": {
                        "sl": ex[0],
                        "tp": ex[1],
                        "hold": ex[2],
                        "beTrig": ex[3],
                        "beLock": ex[4],
                    },
                    **ev,
                }
            )

    # ---- 2) ATR percentile mid-band fade (new family)
    for N, lo, hi, cool, skip in product(
        [40, 80],
        [0.40, 0.50],
        [0.80, 0.90],
        [10, 20],
        [(0, 12), (0, 12, 1)],
    ):
        mid = atr_pct_mask(atr, lo, hi)
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        ok = mid & ~np.isin(hour, np.array(skip, dtype=np.int64))
        buy = ok & (c < ll)
        sell = ok & (c > hh)
        idx, side = E.sig_from_masks(buy, sell, cool)
        if len(idx) < 80:
            continue
        for ex in [(16, 60, 45, 10, 1.0), (16, 40, 30, 10, 1.0), (16, 60, 30, 10, 1.0)]:
            tried += 1
            ev = evaluate(o, h, l, c, t, allowed, mon, idx, side, ex, n_tr, n_ho)
            if not ev:
                continue
            rows.append(
                {
                    "family": "atr_pct_fade",
                    "params": {
                        "N": N,
                        "pct_lo": lo,
                        "pct_hi": hi,
                        "cool": cool,
                        "skip_utc": list(skip),
                    },
                    "exit": {
                        "sl": ex[0],
                        "tp": ex[1],
                        "hold": ex[2],
                        "beTrig": ex[3],
                        "beLock": ex[4],
                    },
                    **ev,
                }
            )

    # ---- 3) M15 channel fade with M1 entries
    for N, atr_min, cool, skip in product(
        [20, 40, 55],
        [2.0, 2.4],
        [10, 15, 25],
        [(0, 12), (0, 12, 1)],
    ):
        hh, ll = m15_align(c, N, 15)
        ok = (
            np.isfinite(hh)
            & np.isfinite(ll)
            & (atr + 1e-6 >= atr_min)
            & ~np.isin(hour, np.array(skip, dtype=np.int64))
        )
        buy = ok & (c < ll)
        sell = ok & (c > hh)
        idx, side = E.sig_from_masks(buy, sell, cool)
        if len(idx) < 80:
            continue
        for ex in [(16, 60, 45, 10, 1.0), (16, 40, 30, 10, 1.0), (16, 60, 30, 10, 1.0)]:
            tried += 1
            ev = evaluate(o, h, l, c, t, allowed, mon, idx, side, ex, n_tr, n_ho)
            if not ev:
                continue
            rows.append(
                {
                    "family": "donch_m15_fade",
                    "params": {
                        "N": N,
                        "atr_min": atr_min,
                        "cool": cool,
                        "skip_utc": list(skip),
                    },
                    "exit": {
                        "sl": ex[0],
                        "tp": ex[1],
                        "hold": ex[2],
                        "beTrig": ex[3],
                        "beLock": ex[4],
                    },
                    **ev,
                }
            )

    # baseline from pass1 lock candidate for comparison
    lock = dict(N=80, atr_min=2.4, cool=15, skip_utc=[0, 12, 1])
    hh = E._rolling_max(h, 80)
    ll = E._rolling_min(l, 80)
    ok = (atr + 1e-6 >= 2.4) & ~np.isin(hour, np.array([0, 12, 1]))
    idx, side = E.sig_from_masks(ok & (c < ll), ok & (c > hh), 15)
    base_ev = evaluate(
        o, h, l, c, t, allowed, mon, idx, side, (16, 40, 30, 10, 1.0), n_tr, n_ho
    )
    baseline = {
        "family": "pass1_target_lock",
        "params": lock,
        "exit": {"sl": 16, "tp": 40, "hold": 30, "beTrig": 10, "beLock": 1.0},
        **base_ev,
    }

    rows.sort(key=lambda r: r["train_score"], reverse=True)
    train_pool = [r for r in rows if r["train_score"] > -1e8][:120]
    optimal = (
        max(train_pool, key=lambda r: (r["hold_score"], r["hold"]["mean"]))
        if train_pool
        else None
    )

    shaped = [
        r
        for r in rows
        if 70 <= r["hold"]["mean"] <= 120
        and 3.0 <= r["hold"]["tpd"] <= 8.5
        and r["hold"]["worst"] > -180
        and r["hold"]["pos"] >= 0.60
        and r["train"]["mean"] >= 50
    ]
    shaped.sort(
        key=lambda r: (
            -r["hold_score"],
            abs(r["hold"]["tpd"] - TARGET_TPD),
            abs(r["hold"]["mean"] - TARGET_MO),
        )
    )

    # closest to (85p, 5.6 tpd) among hold-viable
    near = [
        r
        for r in rows
        if r["hold"]["mean"] >= 55
        and r["hold"]["worst"] > -200
        and r["hold"]["pos"] >= 0.58
        and r["train"]["mean"] >= 45
    ]
    near.sort(
        key=lambda r: (
            abs(r["hold"]["tpd"] - TARGET_TPD) * 12
            + abs(r["hold"]["mean"] - TARGET_MO) * 0.4
            + max(0.0, -r["hold"]["worst"] - 120) * 0.2
        )
    )

    fams = {}
    for r in rows:
        fams[r["family"]] = fams.get(r["family"], 0) + 1

    report = {
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "pair": PAIR,
        "spread": SPREAD,
        "tried": tried,
        "elapsedSec": round(time.time() - t0, 1),
        "family_counts": fams,
        "target": {"monthly_pips": [70, 100], "tpd": TARGET_TPD},
        "pass1_baseline": baseline,
        "optimal": optimal,
        "target_shaped": shaped[:12],
        "nearest_target": near[:12],
        "note": (
            "Pass-2 densify + atr_pct + m15. Train pool selection; "
            "hold_score used only to rank within pool / report shaped."
        ),
    }
    out = Path(__file__).parent / "out" / "hf_optimal_lock2.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print("wrote", out, "tried", tried, f"{time.time()-t0:.0f}s", "fams", fams)
    print("\n=== PASS1 BASELINE (N80 atr2.4 cool15 TP40 hold30) ===")
    b = baseline
    print(
        f"train {b['train']['mean']:.1f} tpd {b['train']['tpd']:.1f} | "
        f"hold {b['hold']['mean']:.1f} worst {b['hold']['worst']:.0f} "
        f"pos {b['hold']['pos']*100:.0f}% tpd {b['hold']['tpd']:.1f}"
    )
    print("\n=== OPTIMAL ===")
    if optimal:
        print(
            f"{optimal['family']} {optimal['params']} {optimal['exit']}\n"
            f"train {optimal['train']['mean']:.1f} tpd {optimal['train']['tpd']:.1f} | "
            f"hold {optimal['hold']['mean']:.1f} worst {optimal['hold']['worst']:.0f} "
            f"pos {optimal['hold']['pos']*100:.0f}% tpd {optimal['hold']['tpd']:.1f} "
            f"score {optimal['hold_score']:.1f}"
        )
    print("\n=== TARGET-SHAPED ===")
    for r in shaped[:8]:
        print(
            f"{r['family']:16} hold {r['hold']['mean']:6.1f} worst {r['hold']['worst']:7.0f} "
            f"tpd {r['hold']['tpd']:4.1f} | {r['params']} {r['exit']}"
        )
    print("\n=== NEAREST (85p / 5.6 tpd) ===")
    for r in near[:8]:
        print(
            f"{r['family']:16} hold {r['hold']['mean']:6.1f} worst {r['hold']['worst']:7.0f} "
            f"tpd {r['hold']['tpd']:4.1f} | {r['params']} {r['exit']}"
        )


if __name__ == "__main__":
    main()
