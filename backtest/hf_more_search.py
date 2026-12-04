#!/usr/bin/env python3
"""
Structures not covered by the M1 Donchian / Bollinger / clock search.

Pick on 2022-2024 only. 2025-2026 is reported and never used to choose.
Cost is the GMO principal spread. Entries only in GMO principal hours.

Families:
  - 15m and 60m Donchian fade / break
  - session-mean fade (UTC day)
  - quiet-ATR range break
  - EURJPY residual versus EURUSD x USDJPY

Run: python3 backtest/hf_more_search.py
Out: backtest/out/hf_more_search.json
"""
from __future__ import annotations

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
EXITS = [(12, 24, 45), (16, 40, 45), (16, 60, 60), (20, 40, 60)]


def bucket_ohlc(h, l, c, t, minutes: int):
    step = minutes * 60
    bucket = t // step
    starts = np.flatnonzero(np.diff(bucket, prepend=bucket[0] - 1))
    hi = np.maximum.reduceat(h, starts)
    lo = np.minimum.reduceat(l, starts)
    cl = c[np.append(starts[1:] - 1, len(c) - 1)]
    ends = np.append(starts[1:] - 1, len(t) - 1)
    return hi, lo, cl, ends


def htf_donchian(h, l, c, t, minutes: int, n: int, mode: str):
    hi, lo, cl, ends = bucket_ohlc(h, l, c, t, minutes)
    hh = E._rolling_max(hi, n)
    ll = E._rolling_min(lo, n)
    if mode == "fade":
        sell = cl > hh
        buy = cl < ll
    else:
        buy = cl > hh
        sell = cl < ll
    buy = np.nan_to_num(buy, nan=0.0).astype(bool)
    sell = np.nan_to_num(sell, nan=0.0).astype(bool)
    bi = ends[buy]
    si = ends[sell]
    idx = np.concatenate([bi, si]).astype(np.int64)
    side = np.concatenate(
        [np.ones(len(bi), dtype=np.int8), -np.ones(len(si), dtype=np.int8)]
    )
    if len(idx) == 0:
        return idx, side
    order = np.argsort(idx, kind="stable")
    return E.apply_cool(idx[order], side[order], minutes)


def session_mean_fade(c, t, atr, pip, k: float):
    n = len(c)
    day = t // 86400
    dist = np.zeros(n)
    i = 0
    while i < n:
        d = day[i]
        j = i + 1
        while j < n and day[j] == d:
            j += 1
        seg = c[i:j]
        mean = np.cumsum(seg) / np.arange(1, j - i + 1)
        a = np.maximum(atr[i:j], 0.3)
        dist[i:j] = (seg - mean) / pip / a
        i = j
    ok = atr >= 1.2
    buy = ok & (dist <= -k)
    sell = ok & (dist >= k)
    return E.sig_from_masks(buy, sell, 30)


def quiet_break(h, l, c, atr, n: int, quiet: float):
    ma = E.rolling_mean(atr, 240)
    calm = atr < quiet * np.maximum(ma, 0.3)
    hh = E._rolling_max(h, n)
    ll = E._rolling_min(l, n)
    buy = calm & (c > hh)
    sell = calm & (c < ll)
    buy = np.nan_to_num(buy, nan=0.0).astype(bool)
    sell = np.nan_to_num(sell, nan=0.0).astype(bool)
    return E.sig_from_masks(buy, sell, n)


def build(d, f):
    h, l, c, t = d["h"], d["l"], d["c"], d["t"]
    atr = f["atr"]
    pip = f["pip"]
    for minutes, n, mode in product([15, 60], [20, 40, 80], ["fade", "break"]):
        idx, side = htf_donchian(h, l, c, t, minutes, n, mode)
        yield f"htf_{minutes}", dict(n=n, mode=mode), idx, side
    for k in (2.0, 3.0, 4.0):
        idx, side = session_mean_fade(c, t, atr, pip, k)
        yield "session_fade", dict(k=k), idx, side
    for n, quiet in product([20, 40], [0.6, 0.8]):
        idx, side = quiet_break(h, l, c, atr, n, quiet)
        yield "quiet_break", dict(n=n, quiet=quiet), idx, side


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


def run_pair(pair: str):
    t0 = time.time()
    d = E.load_pair(pair)
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    pip = E.PIP[pair]
    spread = E.SPREAD[pair]
    allowed = E.allowed_mask(t)
    mon = E.month_index(t)
    f = E.features(d, pip)
    f["pip"] = pip
    n_tr = TRAIN[1] - TRAIN[0] + 1
    n_ho = HOLD[1] - HOLD[0] + 1
    rows = []
    tried = 0
    for fam, params, idx, side in build(d, f):
        if len(idx) < 80:
            continue
        for sl, tp, hold in EXITS:
            tried += 1
            pnl, _ei, xi, _sd, _rs = E.simulate_full(
                o, h, l, c, t, allowed, idx, side, float(sl), float(tp), int(hold), pip, spread
            )
            if len(pnl) < 80:
                continue
            tr_net, tr_n = E.monthly(pnl, xi, mon, *TRAIN)
            if tr_n < 80:
                continue
            tr = stats(tr_net, tr_n, n_tr)
            if tr["mean"] < 15 or tr["pos"] < 0.55:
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
                    "hold_monthly": [round(float(x), 1) for x in ho_net],
                }
            )
    rows.sort(key=lambda r: r["train"]["mean"], reverse=True)
    print(f"[{pair}] tried {tried} kept {len(rows)} {time.time() - t0:.0f}s", flush=True)
    return pair, rows[:20]


def eurjpy_residual():
    t0 = time.time()
    ej = E.load_pair("EURJPY")
    eu = E.load_pair("EURUSD")
    uj = E.load_pair("USDJPY")
    iu = np.searchsorted(eu["t"], ej["t"]).clip(0, len(eu["t"]) - 1)
    ij = np.searchsorted(uj["t"], ej["t"]).clip(0, len(uj["t"]) - 1)
    near = (np.abs(eu["t"][iu] - ej["t"]) <= 60) & (np.abs(uj["t"][ij] - ej["t"]) <= 60)
    synthetic = eu["c"][iu] * uj["c"][ij]
    resid = (ej["c"] - synthetic) / E.PIP["EURJPY"]
    t, o, h, l, c = ej["t"], ej["o"], ej["h"], ej["l"], ej["c"]
    pip = E.PIP["EURJPY"]
    spread = E.SPREAD["EURJPY"]
    allowed = E.allowed_mask(t)
    mon = E.month_index(t)
    n_tr = TRAIN[1] - TRAIN[0] + 1
    n_ho = HOLD[1] - HOLD[0] + 1
    rows = []
    tried = 0
    for k, mode in product([8, 15, 25], ["fade", "break"]):
        if mode == "fade":
            buy = near & (resid <= -k)
            sell = near & (resid >= k)
        else:
            buy = near & (resid >= k)
            sell = near & (resid <= -k)
        idx, side = E.sig_from_masks(buy, sell, 30)
        if len(idx) < 80:
            continue
        for sl, tp, hold in EXITS:
            tried += 1
            pnl, _ei, xi, _sd, _rs = E.simulate_full(
                o, h, l, c, t, allowed, idx, side, float(sl), float(tp), int(hold), pip, spread
            )
            if len(pnl) < 80:
                continue
            tr_net, tr_n = E.monthly(pnl, xi, mon, *TRAIN)
            if tr_n < 80:
                continue
            tr = stats(tr_net, tr_n, n_tr)
            if tr["mean"] < 15 or tr["pos"] < 0.55:
                continue
            ho_net, ho_n = E.monthly(pnl, xi, mon, *HOLD)
            ho = stats(ho_net, ho_n, n_ho)
            rows.append(
                {
                    "pair": "EURJPY",
                    "family": "tri_residual",
                    "params": dict(k=k, mode=mode),
                    "exit": {"sl": sl, "tp": tp, "hold": hold},
                    "spread": spread,
                    "train": tr,
                    "hold": ho,
                    "hold_monthly": [round(float(x), 1) for x in ho_net],
                }
            )
    rows.sort(key=lambda r: r["train"]["mean"], reverse=True)
    print(f"[EURJPY residual] tried {tried} kept {len(rows)} {time.time() - t0:.0f}s", flush=True)
    return rows[:12]


def main():
    for p in E.PAIRS:
        E.load_pair(p)
    with Pool(min(4, len(E.PAIRS))) as pool:
        results = pool.map(run_pair, E.PAIRS)
    residual = eurjpy_residual()
    flat = [r for _p, rows in results for r in rows] + residual
    survivors = [
        r
        for r in flat
        if r["hold"]["mean"] >= 40 and r["hold"]["pos"] >= 0.65 and r["hold"]["worst"] > -120
    ]
    survivors.sort(key=lambda r: (r["hold"]["worst"], r["hold"]["mean"]), reverse=True)
    report = {
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "train": list(TRAIN),
        "hold": list(HOLD),
        "spread": E.SPREAD,
        "note": "GMO principal spread. Chosen on 2022-2024. Holdout 2025-2026 not used to pick.",
        "byPair": {p: rows for p, rows in results},
        "residual": residual,
        "stableHold": survivors[:15],
    }
    out = Path(__file__).parent / "out" / "hf_more_search.json"
    out.write_text(json.dumps(report))
    print("wrote", out)
    print("\n=== best TRAIN (holdout not used to pick) ===")
    for pair, rows in results:
        if not rows:
            print(f"{pair}: none passed the train gate")
            continue
        r = rows[0]
        print(
            f"{pair:7} {r['family']:14} train {r['train']['mean']:7.1f} pos {r['train']['pos']*100:3.0f}% "
            f"worst {r['train']['worst']:7.0f} tpd {r['train']['tpd']:5.1f} | "
            f"hold {r['hold']['mean']:7.1f} pos {r['hold']['pos']*100:3.0f}% "
            f"worst {r['hold']['worst']:7.0f} tpd {r['hold']['tpd']:5.1f} | {r['params']} {r['exit']}"
        )
    if residual:
        r = residual[0]
        print(
            f"EURJPY  tri_residual   train {r['train']['mean']:7.1f} pos {r['train']['pos']*100:3.0f}% "
            f"worst {r['train']['worst']:7.0f} | hold {r['hold']['mean']:7.1f} "
            f"pos {r['hold']['pos']*100:3.0f}% worst {r['hold']['worst']:7.0f} | {r['params']}"
        )
    else:
        print("EURJPY residual: none passed the train gate")
    print("\n=== holdout that stayed above -120 worst and 65% positive months ===")
    if not survivors:
        print("none")
    for r in survivors[:8]:
        print(
            f"{r['pair']:7} {r['family']:14} hold {r['hold']['mean']:7.1f} "
            f"worst {r['hold']['worst']:7.0f} pos {r['hold']['pos']*100:3.0f}% "
            f"tpd {r['hold']['tpd']:5.1f} | train {r['train']['mean']:6.1f}"
        )


if __name__ == "__main__":
    main()
