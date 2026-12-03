#!/usr/bin/env python3
"""
Search higher-frequency / different logic families for monthly-pips edge.

Selection uses ONLY the train window (2022-2024). The 2025-2026 holdout is
reported for the train winners (never used to pick).  Costs: GMO principal
spread per trade, entries only in GMO principal hours.

Run: python3 backtest/hf_search.py [--pairs USDJPY,EURJPY,...]
Out: backtest/out/hf_search.json
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from itertools import product
from multiprocessing import Pool
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E  # noqa: E402

TRAIN = (E.M_2022_01, E.M_2025_01 - 1)
HOLD = (E.M_2025_01, E.M_END)
TRADING_DAYS_PER_MONTH = 21.0

SLS = [3, 5, 8, 12, 16]
RRS = [0.6, 1.0, 1.5, 2.5]
HOLDS = [10, 30, 60, 120]
EXITS = [(sl, round(sl * rr, 1), hold) for sl in SLS for rr in RRS for hold in HOLDS]


def stats(net: np.ndarray, n: int, months: int):
    return {
        "mean": float(net.mean()),
        "pos": float((net > 0).mean()),
        "worst": float(net.min()),
        "n": int(n),
        "tpd": float(n / (months * TRADING_DAYS_PER_MONTH)),
    }


def build_signal_sets(d, f, pair):
    """Yield (family, params, idx, side)."""
    o, h, l, c, t = d["o"], d["h"], d["l"], d["c"], d["t"]
    pip = E.PIP[pair]
    atr, rsi = f["atr"], f["rsi"]
    n = len(c)

    # --- Donchian breakout / fade
    for N in [20, 40, 80, 160]:
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        up = c > hh
        dn = c < ll
        for atr_min, cool, mode in product([0.0, 1.0, 1.6], [5, 15], ["trend", "fade"]):
            ok = (atr >= atr_min) if atr_min > 0 else np.ones(n, bool)
            buy = (up if mode == "trend" else dn) & ok
            sell = (dn if mode == "trend" else up) & ok
            idx, side = E.sig_from_masks(buy, sell, cool)
            yield "donchian", dict(N=N, atr_min=atr_min, cool=cool, mode=mode), idx, side

    # --- Bollinger fade / break
    for bn in [20, 40]:
        m = E.rolling_mean(c, bn)
        s = E.rolling_std(c, bn)
        for k in [2.0, 2.5, 3.0]:
            upb = m + k * s
            lob = m - k * s
            for atr_min, cool in product([0.0, 1.2], [5, 15]):
                ok = (atr >= atr_min) if atr_min > 0 else np.ones(n, bool)
                for rh in [70, 80]:
                    buy = (c < lob) & (rsi < 100 - rh) & ok
                    sell = (c > upb) & (rsi > rh) & ok
                    idx, side = E.sig_from_masks(buy, sell, cool)
                    yield "bb_fade", dict(n=bn, k=k, rh=rh, atr_min=atr_min, cool=cool), idx, side
                buy = (c > upb) & ok
                sell = (c < lob) & ok
                idx, side = E.sig_from_masks(buy, sell, cool)
                yield "bb_break", dict(n=bn, k=k, atr_min=atr_min, cool=cool), idx, side

    # --- Momentum burst (continue / fade)
    for k, thr, cool, mode in product([3, 5, 10, 20], [1.0, 1.5, 2.0, 3.0], [5, 15], ["trend", "fade"]):
        mv = np.full(n, np.nan)
        mv[k:] = (c[k:] - c[:-k]) / pip / np.maximum(atr[k:], 0.3)
        up = mv >= thr
        dn = mv <= -thr
        buy = up if mode == "trend" else dn
        sell = dn if mode == "trend" else up
        idx, side = E.sig_from_masks(buy, sell, cool)
        yield "momentum", dict(k=k, thr=thr, cool=cool, mode=mode), idx, side

    # --- EMA trend + RSI pullback re-entry
    for fast, slow in [(10, 55), (21, 55), (21, 100), (10, 100)]:
        ef = E._ema(c, fast)
        es = E._ema(c, slow)
        for thr, cool in product([35, 40, 45], [5, 15]):
            prev = np.roll(rsi, 1)
            buy = (ef > es) & (prev < thr) & (rsi >= thr)
            sell = (ef < es) & (prev > 100 - thr) & (rsi <= 100 - thr)
            idx, side = E.sig_from_masks(buy, sell, cool)
            yield "ema_pullback", dict(fast=fast, slow=slow, thr=thr, cool=cool), idx, side

    # --- Opening-range breakout / fade
    for start, R, W, mode in product(
        [0, 55, 360, 420, 480, 780, 810, 840], [15, 30, 60], [60, 120], [1, -1]
    ):
        idx, side = E.orb_signals(t, h, l, c, start, R, W, mode)
        yield "orb", dict(start_min=start, range_min=R, window_min=W, mode="break" if mode == 1 else "fade"), idx, side

    # --- Time-of-day drift (fixed direction at a given minute)
    for slot in range(0, 18 * 60, 15):
        for direction in (1, -1):
            idx, side = E.slot_signals(t, slot, direction)
            yield "slot", dict(slot_min=slot, dir=direction), idx, side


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

    per_family: dict[str, list] = {}
    best_overall: list = []
    tried = 0
    for fam, params, idx, side in build_signal_sets(d, f, pair):
        if len(idx) < 50:
            continue
        for sl, tp, hold in EXITS:
            pnl, ei = E.simulate(o, h, l, c, t, allowed, idx, side, float(sl), float(tp), int(hold), pip, spread)
            tried += 1
            if len(pnl) < 100:
                continue
            tr_net, tr_n = E.monthly(pnl, ei, mon, *TRAIN)
            if tr_n < 100:
                continue
            trs = stats(tr_net, tr_n, n_tr)
            if trs["pos"] < 0.5:
                continue
            ho_net, ho_n = E.monthly(pnl, ei, mon, *HOLD)
            hos = stats(ho_net, ho_n, n_ho)
            rec = {
                "pair": pair,
                "family": fam,
                "params": params,
                "exit": {"sl": sl, "tp": tp, "hold": hold},
                "train": trs,
                "hold": hos,
                "train_monthly": [round(float(x), 1) for x in tr_net],
                "hold_monthly": [round(float(x), 1) for x in ho_net],
            }
            lst = per_family.setdefault(fam, [])
            lst.append(rec)
            if len(lst) > 60:
                lst.sort(key=lambda r: r["train"]["mean"], reverse=True)
                del lst[20:]
    out = {}
    for fam, lst in per_family.items():
        lst.sort(key=lambda r: r["train"]["mean"], reverse=True)
        out[fam] = lst[:10]
    print(f"[{pair}] tried={tried} families={len(out)} {time.time()-t0:.0f}s", flush=True)
    return pair, out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pairs", default=",".join(E.PAIRS))
    ap.add_argument("--procs", type=int, default=4)
    args = ap.parse_args()
    pairs = [p.strip() for p in args.pairs.split(",") if p.strip()]
    for p in pairs:
        E.load_pair(p)
    with Pool(min(args.procs, len(pairs))) as pool:
        results = pool.map(run_pair, pairs)
    report = {"at": time.strftime("%Y-%m-%dT%H:%M:%S"), "train": TRAIN, "hold": HOLD, "pairs": dict(results)}
    out = Path(__file__).parent / "out" / "hf_search.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(report))
    print("wrote", out)
    print("\n=== best by TRAIN monthly (holdout shown, not used to pick) ===")
    for pair, fams in results:
        for fam, lst in sorted(fams.items(), key=lambda kv: -kv[1][0]["train"]["mean"]):
            r = lst[0]
            print(
                f"{pair:7s} {fam:12s} train {r['train']['mean']:7.1f}p/mo pos {r['train']['pos']*100:3.0f}% "
                f"tpd {r['train']['tpd']:4.1f} | hold {r['hold']['mean']:7.1f}p/mo pos {r['hold']['pos']*100:3.0f}% "
                f"| {r['params']} {r['exit']}"
            )


if __name__ == "__main__":
    main()
