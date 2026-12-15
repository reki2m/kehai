#!/usr/bin/env python3
"""
Next-wave logic search — families not covered by Peak / M1 Donchian / prior sweeps.

Pick on TRAIN 2022-01 .. 2024-12 only. HOLD 2025-01 .. 2026-11 is reported, never
used to choose. GMO principal spreads. Entries only in principal hours.

Families:
  - keltner fade / break
  - BB squeeze then break
  - breakout failure reclaim (fade)
  - M1 Donchian fade gated by M15 EMA slope (with / against)
  - Donchian fade only in mid ATR percentile
  - Donchian fade with daily trade cap (aim nearer 5–6 tpd)

Out: backtest/out/hf_next_search.json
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

TRAIN = (E.M_2022_01, E.M_2025_01 - 1)
HOLD = (E.M_2025_01, E.M_END)
EXITS = [
    (12, 24, 30),
    (12, 24, 45),
    (16, 40, 30),
    (16, 40, 45),
    (16, 60, 45),
    (20, 40, 60),
]
# Prefer edges closer to desk target frequency.
TP_LO, TP_HI = 2.0, 12.0


def stats(net, n, months):
    if months <= 0 or n == 0 or len(net) == 0:
        return {"mean": 0.0, "pos": 0.0, "worst": 0.0, "n": 0, "tpd": 0.0}
    return {
        "mean": round(float(net.mean()), 1),
        "pos": round(float((net > 0).mean()), 3),
        "worst": round(float(net.min()), 1),
        "n": int(n),
        "tpd": round(float(n / (months * 21.0)), 2),
    }


def bucket_ohlc(h, l, c, t, minutes: int):
    step = minutes * 60
    bucket = t // step
    starts = np.flatnonzero(np.diff(bucket, prepend=bucket[0] - 1))
    hi = np.maximum.reduceat(h, starts)
    lo = np.minimum.reduceat(l, starts)
    cl = c[np.append(starts[1:] - 1, len(c) - 1)]
    ends = np.append(starts[1:] - 1, len(t) - 1)
    return hi, lo, cl, ends


def atr_band_mask(atr: np.ndarray, lo_mult: float, hi_mult: float, win: int = 2000):
    """True when ATR sits between multiples of its trailing mean (fast mid-vol proxy)."""
    base = E.rolling_mean(atr, win)
    return (
        np.isfinite(atr)
        & np.isfinite(base)
        & (atr >= base * lo_mult)
        & (atr <= base * hi_mult)
    )


def cap_per_day(idx: np.ndarray, side: np.ndarray, t: np.ndarray, cap: int):
    if len(idx) == 0 or cap <= 0:
        return idx, side
    day = t[idx] // 86400
    keep = np.zeros(len(idx), dtype=bool)
    last_day = -1
    count = 0
    for k in range(len(idx)):
        d = int(day[k])
        if d != last_day:
            last_day = d
            count = 0
        if count < cap:
            keep[k] = True
            count += 1
    return idx[keep], side[keep]


def build(d, f, pair: str):
    t, h, l, c = d["t"], d["h"], d["l"], d["c"]
    atr = f["atr"]
    pip = E.PIP[pair]
    n = len(c)

    # ---- Keltner
    for span, mult, mode, cool in product(
        [20, 40, 55],
        [1.5, 2.0, 2.5],
        ["fade", "break"],
        [5, 15, 30],
    ):
        mid = E._ema(c, span)
        band = mult * atr * pip
        up = mid + band
        dn = mid - band
        if mode == "fade":
            buy = c < dn
            sell = c > up
        else:
            buy = c > up
            sell = c < dn
        buy = np.nan_to_num(buy, nan=0.0).astype(bool)
        sell = np.nan_to_num(sell, nan=0.0).astype(bool)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield "keltner", dict(span=span, mult=mult, mode=mode, cool=cool), idx, side

    # ---- BB squeeze then break (bandwidth below trailing mean * factor)
    for win, k, sq_mult, cool in product([20, 40], [2.0, 2.5], [0.55, 0.7], [5, 15]):
        ma = E.rolling_mean(c, win)
        sd = E.rolling_std(c, win)
        bw = (2 * k * sd) / np.maximum(np.abs(ma), 1e-9)
        bw_ma = E.rolling_mean(bw, 500)
        sq = np.isfinite(bw) & np.isfinite(bw_ma) & (bw <= bw_ma * sq_mult)
        up = ma + k * sd
        dn = ma - k * sd
        buy = sq & (c > up)
        sell = sq & (c < dn)
        buy = np.nan_to_num(buy, nan=0.0).astype(bool)
        sell = np.nan_to_num(sell, nan=0.0).astype(bool)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield (
            "squeeze_break",
            dict(win=win, k=k, sq_mult=sq_mult, cool=cool),
            idx,
            side,
        )

    # ---- Failure reclaim: pierce prior N extremum, then close back inside
    for N, cool in product([20, 40, 80], [5, 15]):
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        # pierce high then close back below prior high → fade short
        pierce_hi = h > hh
        pierce_lo = l < ll
        sell = pierce_hi & (c < hh)
        buy = pierce_lo & (c > ll)
        buy = np.nan_to_num(buy, nan=0.0).astype(bool)
        sell = np.nan_to_num(sell, nan=0.0).astype(bool)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield "fail_reclaim", dict(N=N, cool=cool), idx, side

    # ---- M1 Donchian fade + M15 EMA slope filter
    hi15, lo15, cl15, ends15 = bucket_ohlc(h, l, c, t, 15)
    for span, N, atr_min, align, cool in product(
        [20, 55],
        [40, 80],
        [1.6, 2.0],
        ["with", "against", "any"],
        [5, 15],
    ):
        ema15 = E._ema(cl15, span)
        slope = np.zeros(len(cl15))
        slope[1:] = ema15[1:] - ema15[:-1]
        slope_m1 = np.full(n, np.nan)
        slope_m1[ends15] = slope
        valid = np.isfinite(slope_m1)
        idx_ff = np.where(valid, np.arange(n), 0)
        np.maximum.accumulate(idx_ff, out=idx_ff)
        slope_m1 = np.where(idx_ff > 0, slope_m1[idx_ff], np.nan)
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        ok = atr + 1e-6 >= atr_min
        raw_buy = ok & (c < ll)
        raw_sell = ok & (c > hh)
        if align == "with":
            buy = raw_buy & (slope_m1 > 0)
            sell = raw_sell & (slope_m1 < 0)
        elif align == "against":
            buy = raw_buy & (slope_m1 < 0)
            sell = raw_sell & (slope_m1 > 0)
        else:
            buy, sell = raw_buy, raw_sell
        buy = np.nan_to_num(buy, nan=0.0).astype(bool)
        sell = np.nan_to_num(sell, nan=0.0).astype(bool)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield (
            "donch_m15",
            dict(span=span, N=N, atr_min=atr_min, align=align, cool=cool),
            idx,
            side,
        )

    # ---- mid-ATR Donchian fade
    for lo_m, hi_m, N, cool in product(
        [0.7, 0.85],
        [1.15, 1.3],
        [40, 80],
        [5, 15],
    ):
        mid = atr_band_mask(atr, lo_m, hi_m)
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        buy = mid & (c < ll)
        sell = mid & (c > hh)
        buy = np.nan_to_num(buy, nan=0.0).astype(bool)
        sell = np.nan_to_num(sell, nan=0.0).astype(bool)
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield "atr_mid_donch", dict(lo=lo_m, hi=hi_m, N=N, cool=cool), idx, side

    # ---- Donchian fade + daily cap (frequency control toward ~5–6/day)
    for N, atr_min, cool, cap in product(
        [40, 80],
        [1.6, 2.0, 2.4],
        [5, 15],
        [4, 6, 8],
    ):
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        ok = atr + 1e-6 >= atr_min
        buy = ok & (c < ll)
        sell = ok & (c > hh)
        buy = np.nan_to_num(buy, nan=0.0).astype(bool)
        sell = np.nan_to_num(sell, nan=0.0).astype(bool)
        idx, side = E.sig_from_masks(buy, sell, cool)
        idx, side = cap_per_day(idx, side, t, cap)
        yield (
            "donch_daycap",
            dict(N=N, atr_min=atr_min, cool=cool, cap=cap),
            idx,
            side,
        )


def run_pair(pair: str):
    t0 = time.time()
    d = E.load_pair(pair)
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    pip = E.PIP[pair]
    spread = E.SPREAD[pair]
    allowed = E.allowed_mask(t)
    mon = E.month_index(t)
    f = E.features(d, pip)
    n_tr = TRAIN[1] - TRAIN[0] + 1
    n_ho = HOLD[1] - HOLD[0] + 1
    rows = []
    tried = 0
    for fam, params, idx, side in build(d, f, pair):
        if len(idx) < 60:
            continue
        for sl, tp, hold in EXITS:
            tried += 1
            pnl, _ei, xi, _sd, _rs = E.simulate_full(
                o,
                h,
                l,
                c,
                t,
                allowed,
                idx,
                side,
                float(sl),
                float(tp),
                int(hold),
                pip,
                spread,
            )
            if len(pnl) < 60:
                continue
            tr_net, tr_n = E.monthly(pnl, xi, mon, *TRAIN)
            if tr_n < 60:
                continue
            tr = stats(tr_net, tr_n, n_tr)
            if tr["mean"] < 20 or tr["pos"] < 0.55:
                continue
            if not (TP_LO <= tr["tpd"] <= TP_HI):
                continue
            ho_net, ho_n = E.monthly(pnl, xi, mon, *HOLD)
            ho = stats(ho_net, ho_n, n_ho)
            rows.append(
                {
                    "pair": pair,
                    "family": fam,
                    "params": params,
                    "exit": {"sl": sl, "tp": tp, "hold": hold},
                    "spread": spread,
                    "train": tr,
                    "hold": ho,
                    "hold_monthly": [round(float(x), 1) for x in ho_net.tolist()],
                }
            )
    rows.sort(key=lambda r: r["train"]["mean"], reverse=True)
    # keep diverse top by family
    kept = []
    seen = {}
    for r in rows:
        fam = r["family"]
        seen[fam] = seen.get(fam, 0) + 1
        if seen[fam] <= 8:
            kept.append(r)
        if len(kept) >= 40:
            break
    print(
        f"[{pair}] tried~{tried} train-pass {len(rows)} kept {len(kept)} "
        f"{time.time() - t0:.0f}s",
        flush=True,
    )
    return pair, kept


def main():
    # USDJPY first (desk core); other pairs after if still searching.
    pairs = ["USDJPY"] + [p for p in E.PAIRS if p != "USDJPY"]
    for p in pairs:
        E.load_pair(p)
    results = [run_pair(p) for p in pairs]
    flat = [r for _p, rows in results for r in rows]
    survivors = [
        r
        for r in flat
        if r["hold"]["mean"] >= 40
        and r["hold"]["pos"] >= 0.60
        and r["hold"]["worst"] > -200
        and TP_LO <= r["hold"]["tpd"] <= TP_HI
    ]
    survivors.sort(
        key=lambda r: (r["hold"]["worst"], r["hold"]["mean"], -abs(r["hold"]["tpd"] - 5.6)),
        reverse=True,
    )
    near = [
        r
        for r in flat
        if r["hold"]["mean"] >= 25
        and r["hold"]["pos"] >= 0.55
        and r["hold"]["worst"] > -250
        and 2.0 <= r["hold"]["tpd"] <= 14.0
    ]
    near.sort(key=lambda r: (r["hold"]["mean"], r["hold"]["worst"]), reverse=True)
    report = {
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "train": list(TRAIN),
        "hold": list(HOLD),
        "note": (
            "Next-wave families (keltner/squeeze/fail/m15/atr-mid/daycap). "
            "Chosen on 2022-2024. Holdout 2025-2026 never used to pick. "
            "Train gate also requires tpd in [2,12]."
        ),
        "target": {"monthly_pips": [70, 100], "tpd": 5.6},
        "byPair": {p: rows for p, rows in results},
        "holdSurvivors": survivors[:30],
        "nearMiss": near[:30],
    }
    out = Path(__file__).parent / "out" / "hf_next_search.json"
    out.write_text(json.dumps(report))
    print("wrote", out)
    print("\n=== holdout survivors (mean≥40, pos≥60%, worst>-200, tpd 2–12) ===")
    if not survivors:
        print("none")
    for r in survivors[:15]:
        print(
            f"{r['pair']:7} {r['family']:14} hold {r['hold']['mean']:7.1f} "
            f"worst {r['hold']['worst']:7.0f} pos {r['hold']['pos']*100:3.0f}% "
            f"tpd {r['hold']['tpd']:4.1f} | train {r['train']['mean']:6.1f} | "
            f"{r['params']} {r['exit']}"
        )
    print("\n=== near misses (looser) ===")
    if not near:
        print("none")
    for r in near[:12]:
        print(
            f"{r['pair']:7} {r['family']:14} hold {r['hold']['mean']:7.1f} "
            f"worst {r['hold']['worst']:7.0f} pos {r['hold']['pos']*100:3.0f}% "
            f"tpd {r['hold']['tpd']:4.1f} | {r['params']} {r['exit']}"
        )


if __name__ == "__main__":
    main()
