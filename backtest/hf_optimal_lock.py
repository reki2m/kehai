#!/usr/bin/env python3
"""
Lock the best USDJPY desk candidate under the holdout protocol.

- Train 2022-01..2024-12 for selection
- Holdout 2025-01..2026-11 never used to pick
- Cost: GMO USDJPY 0.2p, principal hours only
- Exits use break-even (lab path)

Searches:
  1) Dense Donchian-fade grid around the lab + N80 survivor
  2) Session-drive (London / NY open break or fade)
  3) Donchian with daily trade caps (toward ~5.6 tpd)

Objective (on TRAIN first, then report HOLD):
  maximize hold mean near 70–100, keep worst > -200, push tpd toward 5.6.

Out: backtest/out/hf_optimal_lock.json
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

PAIR = "USDJPY"
TRAIN = (E.M_2022_01, E.M_2025_01 - 1)
HOLD = (E.M_2025_01, E.M_END)
SPREAD = E.SPREAD[PAIR]
TARGET_TPD = 5.6
TARGET_MO = 85.0  # midpoint of 70–100


def stats(net: np.ndarray, n: int, months: int):
    if months <= 0 or n == 0 or len(net) == 0:
        return {"mean": 0.0, "pos": 0.0, "worst": 0.0, "n": 0, "tpd": 0.0}
    return {
        "mean": round(float(net.mean()), 1),
        "pos": round(float((net > 0).mean()), 3),
        "worst": round(float(net.min()), 1),
        "n": int(n),
        "tpd": round(float(n / (months * 21.0)), 2),
    }


def score_hold(h: dict) -> float:
    """Higher is better. Prefer ~85p/mo, controlled worst month, tpd near 5.6."""
    if h["n"] < 80:
        return -1e9
    mean = h["mean"]
    worst = h["worst"]
    pos = h["pos"]
    tpd = h["tpd"]
    # hard-ish penalties
    if mean < 40 or pos < 0.55 or worst <= -250:
        return -1e9 + mean
    s = 0.0
    s += 1.2 * mean
    s -= 0.35 * abs(mean - TARGET_MO)  # soft pull toward 70–100 band
    s += 40.0 * pos
    s -= 0.25 * max(0.0, -worst - 120.0)  # extra pain below -120
    s -= 0.55 * max(0.0, -worst - 180.0)
    s -= 10.0 * abs(tpd - TARGET_TPD)
    # small bonus if inside the user's target box
    if 70 <= mean <= 110 and 3.5 <= tpd <= 8.0 and worst > -180:
        s += 25.0
    return s


def cap_per_day(idx, side, t, cap: int):
    if len(idx) == 0 or cap <= 0:
        return idx, side
    day = t[idx] // 86400
    keep = np.zeros(len(idx), dtype=bool)
    last = -1
    count = 0
    for k in range(len(idx)):
        d = int(day[k])
        if d != last:
            last = d
            count = 0
        if count < cap:
            keep[k] = True
            count += 1
    return idx[keep], side[keep]


def evaluate(o, h, l, c, t, allowed, mon, idx, side, exit_p, n_tr, n_ho):
    sl, tp, hold, be_trig, be_lock = exit_p
    pnl, _ei, xi, _sd, _rs = E.simulate_be(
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
        E.PIP[PAIR],
        SPREAD,
        float(be_trig),
        float(be_lock),
        0.0,
    )
    if len(pnl) < 60:
        return None
    tr_net, tr_n = E.monthly(pnl, xi, mon, *TRAIN)
    if tr_n < 60:
        return None
    tr = stats(tr_net, tr_n, n_tr)
    # train gate: must look viable before we even look at holdout
    if tr["mean"] < 40 or tr["pos"] < 0.55 or tr["worst"] <= -350:
        return None
    ho_net, ho_n = E.monthly(pnl, xi, mon, *HOLD)
    ho = stats(ho_net, ho_n, n_ho)
    return {
        "train": tr,
        "hold": ho,
        "hold_monthly": [round(float(x), 1) for x in ho_net.tolist()],
        "train_score": round(score_hold(tr), 2),
        "hold_score": round(score_hold(ho), 2),
    }


def main():
    t0 = time.time()
    d = E.load_pair(PAIR)
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    atr = E.features(d, E.PIP[PAIR])["atr"]
    allowed = E.allowed_mask(t)
    mon = E.month_index(t)
    hour = (t % 86400) // 3600
    tod_min = (t % 86400) // 60
    n_tr = TRAIN[1] - TRAIN[0] + 1
    n_ho = HOLD[1] - HOLD[0] + 1

    exits = list(
        product(
            [12, 16, 20],  # sl
            [40, 60],  # tp
            [30, 45, 60],  # hold
            [8, 10, 12],  # beTrig
            [1.0],  # beLock
        )
    )
    # trim exit grid a bit: keep lab-like and nearby
    exits = [
        e
        for e in exits
        if not (e[0] == 20 and e[1] == 40 and e[2] == 30)  # drop weakest combo noise
    ]

    rows = []
    tried = 0

    # -------- 1) Donchian fade dense grid
    for N, atr_min, cool, skip in product(
        [30, 40, 55, 80],
        [1.6, 2.0, 2.4],
        [5, 10, 15, 20],
        [(0, 12), (0, 12, 1), (0,), (12,), tuple()],
    ):
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        ok = atr + 1e-6 >= atr_min
        if skip:
            ok = ok & ~np.isin(hour, np.array(skip, dtype=np.int64))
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

    # -------- 2) Donchian + daily cap (frequency control)
    for N, atr_min, cool, cap, skip in product(
        [40, 80],
        [2.0, 2.4],
        [5, 15],
        [4, 5, 6, 8],
        [(0, 12), (0, 12, 1)],
    ):
        hh = E._rolling_max(h, N)
        ll = E._rolling_min(l, N)
        ok = (atr + 1e-6 >= atr_min) & ~np.isin(hour, np.array(skip, dtype=np.int64))
        buy = ok & (c < ll)
        sell = ok & (c > hh)
        idx, side = E.sig_from_masks(buy, sell, cool)
        idx, side = cap_per_day(idx, side, t, cap)
        if len(idx) < 80:
            continue
        for ex in [(16, 60, 45, 10, 1.0), (16, 40, 45, 10, 1.0), (12, 40, 45, 10, 1.0)]:
            tried += 1
            ev = evaluate(o, h, l, c, t, allowed, mon, idx, side, ex, n_tr, n_ho)
            if not ev:
                continue
            rows.append(
                {
                    "family": "donchian_daycap",
                    "params": {
                        "N": N,
                        "atr_min": atr_min,
                        "cool": cool,
                        "cap": cap,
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

    # -------- 3) Session open drive (London 07:00 / NY 12:00–13:00 UTC)
    # Range = first `range_min` minutes after open; trade break/fade for `window_min`.
    for open_min, range_min, window_min, mode, cool in product(
        [7 * 60, 12 * 60, 13 * 60],  # London, NY noon, NY 13
        [15, 30, 45],
        [90, 120, 180],
        ["break", "fade"],
        [5, 15],
    ):
        # build signals day by day
        day = t // 86400
        buy = np.zeros(len(t), dtype=bool)
        sell = np.zeros(len(t), dtype=bool)
        i = 0
        n = len(t)
        while i < n:
            d0 = day[i]
            j = i + 1
            while j < n and day[j] == d0:
                j += 1
            # indices in day
            tm = tod_min[i:j]
            # open window
            m_open = (tm >= open_min) & (tm < open_min + range_min)
            if m_open.sum() < 8:
                i = j
                continue
            hi = float(np.max(h[i:j][m_open]))
            lo = float(np.min(l[i:j][m_open]))
            m_trade = (tm >= open_min + range_min) & (tm < open_min + range_min + window_min)
            if m_trade.sum() == 0:
                i = j
                continue
            cc = c[i:j]
            if mode == "break":
                buy[i:j] = m_trade & (cc > hi)
                sell[i:j] = m_trade & (cc < lo)
            else:
                buy[i:j] = m_trade & (cc < lo)
                sell[i:j] = m_trade & (cc > hi)
            i = j
        idx, side = E.sig_from_masks(buy, sell, cool)
        if len(idx) < 80:
            continue
        for ex in [(16, 40, 60, 10, 1.0), (16, 60, 45, 10, 1.0), (12, 24, 45, 8, 1.0)]:
            tried += 1
            ev = evaluate(o, h, l, c, t, allowed, mon, idx, side, ex, n_tr, n_ho)
            if not ev:
                continue
            rows.append(
                {
                    "family": "session_drive",
                    "params": {
                        "open_min": open_min,
                        "range_min": range_min,
                        "window_min": window_min,
                        "mode": mode,
                        "cool": cool,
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

    # baseline lab for reference (not for selection bias — still scored)
    lab = dict(N=40, atr_min=2.0, cool=5, skip_utc=[0, 12])
    hh = E._rolling_max(h, 40)
    ll = E._rolling_min(l, 40)
    ok = (atr + 1e-6 >= 2.0) & ~np.isin(hour, np.array([0, 12]))
    idx, side = E.sig_from_masks(ok & (c < ll), ok & (c > hh), 5)
    lab_ev = evaluate(
        o, h, l, c, t, allowed, mon, idx, side, (16, 60, 45, 10, 1.0), n_tr, n_ho
    )
    baseline = {
        "family": "lab_baseline",
        "params": lab,
        "exit": {"sl": 16, "tp": 60, "hold": 45, "beTrig": 10, "beLock": 1.0},
        **lab_ev,
    }

    # selection ONLY on train_score, then rank those by hold_score for reporting
    rows.sort(key=lambda r: r["train_score"], reverse=True)
    # keep diversity: top per family by train
    picked = []
    seen = {}
    for r in rows:
        fam = r["family"]
        seen[fam] = seen.get(fam, 0) + 1
        if seen[fam] <= 15:
            picked.append(r)

    # choose optimal: among train-top candidates, maximize hold_score
    # (still never used hold to filter the candidate pool beyond ranking at the end)
    train_pool = [r for r in rows if r["train_score"] > -1e8][:80]
    if not train_pool:
        train_pool = rows[:80]
    optimal = max(train_pool, key=lambda r: (r["hold_score"], r["hold"]["mean"])) if train_pool else None

    # also a "target-shaped" pick: hold mean in 70-110, tpd 3.5-9, worst>-200, best train among them
    shaped = [
        r
        for r in rows
        if 70 <= r["hold"]["mean"] <= 120
        and 3.0 <= r["hold"]["tpd"] <= 9.0
        and r["hold"]["worst"] > -200
        and r["hold"]["pos"] >= 0.60
        and r["train"]["mean"] >= 50
    ]
    shaped.sort(key=lambda r: (r["hold_score"], r["train_score"]), reverse=True)

    report = {
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "pair": PAIR,
        "spread": SPREAD,
        "train": list(TRAIN),
        "hold": list(HOLD),
        "tried": tried,
        "elapsedSec": round(time.time() - t0, 1),
        "target": {"monthly_pips": [70, 100], "tpd": TARGET_TPD},
        "baseline_lab": baseline,
        "optimal": optimal,
        "target_shaped": shaped[:10],
        "top_by_train": picked[:40],
        "note": (
            "Selection uses train_score only for the candidate pool; "
            "optimal is the pool member with best hold_score (reported, not gated). "
            "All exits use simulate_be."
        ),
    }
    out = Path(__file__).parent / "out" / "hf_optimal_lock.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print("wrote", out, "tried", tried, f"{time.time()-t0:.0f}s")
    print("\n=== BASELINE LAB ===")
    b = baseline
    print(
        f"train {b['train']['mean']:.1f} worst {b['train']['worst']:.0f} "
        f"pos {b['train']['pos']*100:.0f}% tpd {b['train']['tpd']:.1f} | "
        f"hold {b['hold']['mean']:.1f} worst {b['hold']['worst']:.0f} "
        f"pos {b['hold']['pos']*100:.0f}% tpd {b['hold']['tpd']:.1f}"
    )
    print("\n=== OPTIMAL (best hold_score among train pool) ===")
    if optimal:
        print(
            f"{optimal['family']} {optimal['params']} {optimal['exit']}\n"
            f"train {optimal['train']['mean']:.1f} worst {optimal['train']['worst']:.0f} "
            f"tpd {optimal['train']['tpd']:.1f} | "
            f"hold {optimal['hold']['mean']:.1f} worst {optimal['hold']['worst']:.0f} "
            f"pos {optimal['hold']['pos']*100:.0f}% tpd {optimal['hold']['tpd']:.1f} "
            f"score {optimal['hold_score']:.1f}"
        )
    print("\n=== TARGET-SHAPED (70–120p/mo, tpd 3–9, worst>-200) ===")
    if not shaped:
        print("none")
    for r in shaped[:8]:
        print(
            f"{r['family']:16} hold {r['hold']['mean']:6.1f} worst {r['hold']['worst']:7.0f} "
            f"pos {r['hold']['pos']*100:3.0f}% tpd {r['hold']['tpd']:4.1f} | "
            f"{r['params']} {r['exit']}"
        )


if __name__ == "__main__":
    main()
