#!/usr/bin/env python3
"""
Audit every Donchian core inside lab CORE_BANDS on holdout 2025-01+.
Only combos that pass the lab holdout gate are adoptable; others revert to lock.

Gate (same as labHoldoutGate): meanMonth≥40, posMonth≥60%, worstMonth>−200.
"""
from __future__ import annotations

import json
import sys
import time
from datetime import datetime, timezone
from itertools import product
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E  # noqa: E402

PAIR = "USDJPY"
M0 = (2025 - 1970) * 12
M1 = E.M_END
LOCK = dict(N=70, atrMin=3.0, cool=40, sl=12.0, tp=40.0, hold=30, beTrig=10.0, beLock=1.0)
EXCLUDE = [0, 1, 12]

# Match src/lib/labCoreEvolve.ts CORE_BANDS (N/SL/TP primary; companions on lock grid)
NS = [60, 65, 70, 75, 80]
ATRS = [2.5, 2.6, 2.7, 2.8, 2.9, 3.0, 3.1, 3.2, 3.3, 3.4, 3.5]
COOLS = [30, 35, 40, 45, 50]
SLS = [10, 11, 12, 13, 14]
TPS = list(range(35, 46))
HOLDS = [25, 30, 35]


def gate(nets: list[float]) -> tuple[bool, dict]:
    if not nets:
        return False, {"meanMonthNet": 0, "posMonthPct": 0, "worstMonthNet": 0}
    mean = float(np.mean(nets))
    pos = float(np.mean([n > 0 for n in nets]))
    worst = float(min(nets))
    summary = {
        "meanMonthNet": round(mean, 1),
        "posMonthPct": round(pos, 3),
        "worstMonthNet": round(worst, 1),
        "months": len(nets),
    }
    ok = mean >= 40 and pos >= 0.60 and worst > -200
    return ok, summary


def run_one(d, atr, hour, allowed, mon, N, atrMin, cool, sl, tp, hold):
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    pip = E.PIP[PAIR]
    hh = E._rolling_max(h, N)
    ll = E._rolling_min(l, N)
    ok = (atr + 1e-6 >= atrMin) & ~np.isin(hour, np.array(EXCLUDE))
    idx, side = E.sig_from_masks(ok & (c < ll), ok & (c > hh), cool)
    if len(idx) == 0:
        return False, {"meanMonthNet": 0, "posMonthPct": 0, "worstMonthNet": 0, "n": 0}
    pnl, ei, xi, sd, rs = E.simulate_be(
        o, h, l, c, t, allowed, idx, side, sl, tp, hold, pip, E.SPREAD[PAIR], 10.0, 1.0, 0.0
    )
    sel = (mon[xi] >= M0) & (mon[xi] <= M1)
    p = pnl[sel]
    x = xi[sel]
    months: dict[int, list[float]] = {}
    for p_, xi_ in zip(p, x):
        months.setdefault(int(mon[xi_]), []).append(float(p_))
    nets = [float(np.sum(months[m])) for m in range(M0, M1 + 1) if m in months and months[m]]
    ok, summary = gate(nets)
    summary["n"] = int(sel.sum())
    summary["totalNet"] = round(float(p.sum()), 1) if len(p) else 0
    return ok, summary


def main():
    # Full N×SL×TP with atr/cool/hold locked; plus 1-step companion grid at lock N/SL/TP.
    t0 = time.time()
    d = E.load_pair(PAIR)
    t = d["t"]
    pip = E.PIP[PAIR]
    atr = E.features(d, pip)["atr"]
    hour = (t % 86400) // 3600
    allowed = E.allowed_mask(t)
    mon = E.month_index(t)

    combos = []
    # Primary: N / SL / TP inside bands (companions at lock)
    for N, sl, tp in product(NS, SLS, TPS):
        combos.append((N, 3.0, 40, sl, tp, 30))
    # Companion moves (atr/cool/hold) at lock N/SL/TP
    for atrMin, cool, hold in product(ATRS, COOLS, HOLDS):
        combos.append((70, atrMin, cool, 12.0, 40.0, hold))
    # Dedup
    combos = sorted(set(combos))

    passed = []
    failed_n = 0
    lock_key = (70, 3.0, 40, 12.0, 40.0, 30)
    for i, (N, atrMin, cool, sl, tp, hold) in enumerate(combos):
        ok, summary = run_one(d, atr, hour, allowed, mon, N, atrMin, cool, sl, tp, hold)
        key = {
            "n": int(N),
            "atrMin": float(atrMin),
            "cool": int(cool),
            "sl": float(sl),
            "tp": float(tp),
            "hold": int(hold),
        }
        if ok:
            passed.append({**key, "holdout": summary})
        else:
            failed_n += 1
        if (i + 1) % 50 == 0:
            print(f"… {i+1}/{len(combos)} passed={len(passed)}", flush=True)

    # Ensure lock is present if it passes (it should)
    lock_ok, lock_sum = run_one(d, atr, hour, allowed, mon, *lock_key)
    report = {
        "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "pair": PAIR,
        "holdoutFrom": "2025-01",
        "gate": {"minMeanMonth": 40, "minPosMonth": 0.6, "worstFloor": -200},
        "lock": {
            "n": 70,
            "atrMin": 3.0,
            "cool": 40,
            "sl": 12.0,
            "tp": 40.0,
            "hold": 30,
            "passed": lock_ok,
            "holdout": lock_sum,
        },
        "tried": len(combos),
        "passedN": len(passed),
        "failedN": failed_n,
        "passed": passed,
        "elapsedSec": round(time.time() - t0, 1),
        "note": "Only listed cores may be adopted by labCoreEvolve; else revert to lock.",
    }
    out = Path(__file__).parent / "out" / "hf_core_band_allowlist.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print("wrote", out)
    print("tried", report["tried"], "passed", report["passedN"], "lock_ok", lock_ok)
    print("elapsed", report["elapsedSec"], "s")


if __name__ == "__main__":
    main()
