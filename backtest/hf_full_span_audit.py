#!/usr/bin/env python3
"""
Full-span lock audit: USDJPY Donchian N70/ATR≥3/cool40/SL12/TP40
from 2020-01 through latest (data covers ~2020-01 → 2026-12).

Writes:
  - backtest/out/hf_full_span_audit.json  (full monthly + yearly)
  - src/data/hf_full_span_prior.json      (compact prior for lab learn)
"""
from __future__ import annotations

import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E  # noqa: E402

PAIR = "USDJPY"
SPEC = dict(
    N=70,
    atrMin=3.0,
    cool=40,
    excludeUtcHours=[0, 1, 12],
    sl=12.0,
    tp=40.0,
    hold=30,
    beTrig=10.0,
    beLock=1.0,
)
M0 = (2020 - 1970) * 12  # 2020-01
M1 = E.M_END
ROOT = Path(__file__).parent
OUT = ROOT / "out" / "hf_full_span_audit.json"
PRIOR = ROOT.parent / "src" / "data" / "hf_full_span_prior.json"


def ym_label(m: int) -> str:
    y = 1970 + m // 12
    mo = m % 12 + 1
    return f"{y}-{mo:02d}"


def main() -> None:
    t0 = time.time()
    d = E.load_pair(PAIR)
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    pip = E.PIP[PAIR]
    allowed = E.allowed_mask(t)
    mon = E.month_index(t)
    atr = E.features(d, pip)["atr"]
    hour = (t % 86400) // 3600
    hh = E._rolling_max(h, SPEC["N"])
    ll = E._rolling_min(l, SPEC["N"])
    ok = (atr + 1e-6 >= SPEC["atrMin"]) & ~np.isin(
        hour, np.array(SPEC["excludeUtcHours"])
    )
    idx, side = E.sig_from_masks(ok & (c < ll), ok & (c > hh), SPEC["cool"])
    pnl, ei, xi, sd, rs = E.simulate_be(
        o,
        h,
        l,
        c,
        t,
        allowed,
        idx,
        side,
        SPEC["sl"],
        SPEC["tp"],
        SPEC["hold"],
        pip,
        E.SPREAD[PAIR],
        SPEC["beTrig"],
        SPEC["beLock"],
        0.0,
    )

    sel = (mon[xi] >= M0) & (mon[xi] <= M1)
    p = pnl[sel]
    x = xi[sel]

    months: dict[int, list[float]] = {}
    for p_, xi_ in zip(p, x):
        months.setdefault(int(mon[xi_]), []).append(float(p_))

    monthly = []
    weak = []
    for m in range(M0, M1 + 1):
        arr = np.array(months.get(m, []), dtype=float)
        label = ym_label(m)
        if len(arr) == 0:
            row = {
                "ym": label,
                "n": 0,
                "net": 0.0,
                "win": 0.0,
                "worstTrade": 0.0,
                "bestTrade": 0.0,
            }
        else:
            row = {
                "ym": label,
                "n": int(len(arr)),
                "net": round(float(arr.sum()), 1),
                "win": round(float((arr > 0).mean()) * 100, 1),
                "worstTrade": round(float(arr.min()), 1),
                "bestTrade": round(float(arr.max()), 1),
            }
            if row["net"] < -80 or (row["net"] < 0 and row["win"] < 48):
                weak.append(
                    {
                        "ym": row["ym"],
                        "net": row["net"],
                        "n": row["n"],
                        "win": row["win"],
                    }
                )
        monthly.append(row)

    # yearly rollup
    by_year: dict[str, list[dict]] = {}
    for row in monthly:
        y = row["ym"][:4]
        by_year.setdefault(y, []).append(row)
    yearly = []
    for y in sorted(by_year):
        rows = by_year[y]
        nets = [r["net"] for r in rows if r["n"] > 0]
        trades = sum(r["n"] for r in rows)
        yearly.append(
            {
                "year": int(y),
                "months": len(nets),
                "n": trades,
                "net": round(float(sum(nets)), 1) if nets else 0.0,
                "meanMonthNet": round(float(np.mean(nets)), 1) if nets else 0.0,
                "posMonthPct": round(float(np.mean([n > 0 for n in nets]) * 100), 1)
                if nets
                else 0.0,
                "worstMonth": round(float(min(nets)), 1) if nets else 0.0,
                "bestMonth": round(float(max(nets)), 1) if nets else 0.0,
            }
        )

    nets = [r["net"] for r in monthly if r["n"] > 0]
    summary = {
        "from": ym_label(M0),
        "to": ym_label(M1),
        "months": len(nets),
        "meanMonthNet": round(float(np.mean(nets)), 1) if nets else 0.0,
        "posMonthPct": round(float(np.mean([n > 0 for n in nets]) * 100), 1)
        if nets
        else 0.0,
        "worstMonth": round(float(min(nets)), 1) if nets else 0.0,
        "bestMonth": round(float(max(nets)), 1) if nets else 0.0,
        "totalTrades": int(sel.sum()),
        "totalNet": round(float(p.sum()), 1) if len(p) else 0.0,
        "tpd": round(float(sel.sum()) / max(len(nets) * 21, 1), 2),
        "ev": round(float(p.mean()), 3) if len(p) else 0.0,
        "winPct": round(float((p > 0).mean()) * 100, 1) if len(p) else 0.0,
    }

    # Learning lessons (soft ops — never rewrite lock).
    lessons = [
        f"2020-26検証: 月次平均{summary['meanMonthNet']}p · 勝月{summary['posMonthPct']}% · EV{summary['ev']}p",
        f"最悪月{summary['worstMonth']}p · 最良{summary['bestMonth']}p · 総ネット{summary['totalNet']}p/{summary['totalTrades']}本",
    ]
    # Calendar seasonality: months that appear weak often
    month_buckets: dict[int, list[float]] = {i: [] for i in range(1, 13)}
    for row in monthly:
        if row["n"] <= 0:
            continue
        mo = int(row["ym"][5:7])
        month_buckets[mo].append(row["net"])
    seasonal_weak = []
    for mo, vals in month_buckets.items():
        if len(vals) < 3:
            continue
        mean = float(np.mean(vals))
        pos = float(np.mean([v > 0 for v in vals]))
        if mean < 20 or pos < 0.45:
            seasonal_weak.append({"month": mo, "meanNet": round(mean, 1), "posPct": round(pos * 100, 1)})
    seasonal_weak.sort(key=lambda x: x["meanNet"])
    if seasonal_weak:
        top = seasonal_weak[:3]
        lessons.append(
            "季節弱月 "
            + " · ".join(f"{x['month']}月平均{x['meanNet']}p" for x in top)
            + "→守勢寄り"
        )

    # Year regimes
    soft_years = [y for y in yearly if y["meanMonthNet"] < 40 or y["posMonthPct"] < 55]
    strong_years = [y for y in yearly if y["meanMonthNet"] >= 70 and y["posMonthPct"] >= 65]
    if soft_years:
        lessons.append(
            "弱い年 "
            + " · ".join(f"{y['year']}(月次{y['meanMonthNet']}p)" for y in soft_years[:3])
            + "→日次上限を早めに締める"
        )
    if strong_years:
        lessons.append(
            "強い年 "
            + " · ".join(str(y["year"]) for y in strong_years[:3])
            + "は感度アップ可（帯内のみ）"
        )

    # Split train-like vs holdout-like for transparency (not for re-selection)
    train_rows = [r for r in monthly if "2020-01" <= r["ym"] <= "2024-12" and r["n"] > 0]
    hold_rows = [r for r in monthly if r["ym"] >= "2025-01" and r["n"] > 0]

    def pack(rows: list[dict]) -> dict:
        nets_ = [r["net"] for r in rows]
        return {
            "months": len(nets_),
            "meanMonthNet": round(float(np.mean(nets_)), 1) if nets_ else 0.0,
            "posMonthPct": round(float(np.mean([n > 0 for n in nets_]) * 100), 1)
            if nets_
            else 0.0,
            "worstMonth": round(float(min(nets_)), 1) if nets_ else 0.0,
            "bestMonth": round(float(max(nets_)), 1) if nets_ else 0.0,
            "totalNet": round(float(sum(nets_)), 1) if nets_ else 0.0,
            "totalTrades": int(sum(r["n"] for r in rows)),
        }

    report = {
        "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "pair": PAIR,
        "spec": SPEC,
        "dataFromUtc": datetime.fromtimestamp(int(t[0]), tz=timezone.utc).isoformat(),
        "dataLastUtc": datetime.fromtimestamp(int(t[-1]), tz=timezone.utc).isoformat(),
        "span": {"from": ym_label(M0), "to": ym_label(M1)},
        "summary": summary,
        "trainLike2020_2024": pack(train_rows),
        "holdoutLike2025_2026": pack(hold_rows),
        "yearly": yearly,
        "monthly": monthly,
        "weakMonths": weak[:40],
        "seasonalWeak": seasonal_weak,
        "lessons": lessons,
        "notes": [
            "Lock unchanged: N70/ATR3/cool40/SL12/TP40/hold30/BE10→+1.",
            "Full span is for soft learn priors only — core still gated by 2025-01 allowlist.",
            "GMO principal hours + 0.2p spread.",
        ],
        "elapsedSec": round(time.time() - t0, 1),
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print("wrote", OUT)
    print("summary", json.dumps(summary, ensure_ascii=False))
    print("yearly", json.dumps(yearly, ensure_ascii=False))

    prior = {
        "kind": "lab-full-span-prior-v1",
        "pair": PAIR,
        "specLock": "N70|ATR3|cool40|SL12|TP40|hold30|BE10/1",
        "from": summary["from"],
        "to": summary["to"],
        "at": report["at"],
        "summary": summary,
        "trainLike2020_2024": report["trainLike2020_2024"],
        "holdoutLike2025_2026": report["holdoutLike2025_2026"],
        "yearly": yearly,
        "weakMonths": weak[:24],
        "seasonalWeak": seasonal_weak,
        "lessons": lessons,
        "defendHints": {
            "monthSoft": -50,
            "monthHard": -80,
            "seasonalTightenMonths": [x["month"] for x in seasonal_weak[:4]],
            "weakWinPct": 48,
        },
    }
    PRIOR.parent.mkdir(parents=True, exist_ok=True)
    PRIOR.write_text(json.dumps(prior, ensure_ascii=False, indent=2) + "\n")
    print("wrote", PRIOR)
    print("lessons:")
    for L in lessons:
        print(" ", L)
    print("elapsed", report["elapsedSec"], "s")


if __name__ == "__main__":
    main()
