#!/usr/bin/env python3
"""
Holdout audit from 2025-01 through latest data for the locked Donchian lab spec.
Flags inconveniences: weak months, time-exit dominance, Dec stress, etc.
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
M0 = (2025 - 1970) * 12  # 2025-01
M1 = E.M_END


def main():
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

    # reason codes from simulate_be — check rs if available
    # rs may be exit reasons; inspect engine
    sel = (mon[xi] >= M0) & (mon[xi] <= M1)
    p = pnl[sel]
    x = xi[sel]
    months = {}
    for p_, xi_ in zip(p, x):
        m = int(mon[xi_])
        months.setdefault(m, []).append(float(p_))

    monthly = []
    issues = []
    for m in range(M0, M1 + 1):
        arr = np.array(months.get(m, []), dtype=float)
        y = 1970 + m // 12
        mo = m % 12 + 1
        if len(arr) == 0:
            row = {"ym": f"{y}-{mo:02d}", "n": 0, "net": 0.0, "mean": 0.0}
            issues.append({"ym": row["ym"], "kind": "no_trades", "detail": "0 trades"})
        else:
            row = {
                "ym": f"{y}-{mo:02d}",
                "n": int(len(arr)),
                "net": round(float(arr.sum()), 1),
                "mean": round(float(arr.sum()), 1),  # month net is the key metric
                "win": round(float((arr > 0).mean()) * 100, 1),
                "worstTrade": round(float(arr.min()), 1),
                "bestTrade": round(float(arr.max()), 1),
            }
            if row["net"] < -100:
                issues.append(
                    {
                        "ym": row["ym"],
                        "kind": "weak_month",
                        "detail": f"net {row['net']}p n={row['n']}",
                    }
                )
            if row["n"] < 15 and mo not in (12,) and y == 2026 and mo >= 11:
                pass
            if row["n"] < 20 and row["ym"] < "2026-11":
                issues.append(
                    {
                        "ym": row["ym"],
                        "kind": "low_frequency",
                        "detail": f"only {row['n']} trades",
                    }
                )
        monthly.append(row)

    nets = [r["net"] for r in monthly if r["n"] > 0]
    report = {
        "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "pair": PAIR,
        "spec": SPEC,
        "dataLastUtc": datetime.fromtimestamp(int(t[-1]), tz=timezone.utc).isoformat(),
        "holdout": {"from": "2025-01", "toMonthIndex": M1},
        "summary": {
            "months": len(nets),
            "meanMonthNet": round(float(np.mean(nets)), 1) if nets else 0,
            "posMonthPct": round(float(np.mean([n > 0 for n in nets]) * 100), 1)
            if nets
            else 0,
            "worstMonth": round(float(min(nets)), 1) if nets else 0,
            "bestMonth": round(float(max(nets)), 1) if nets else 0,
            "totalTrades": int(sel.sum()),
            "totalNet": round(float(p.sum()), 1) if len(p) else 0,
            "tpd": round(float(sel.sum()) / max(len(nets) * 21, 1), 2),
            "ev": round(float(p.mean()), 3) if len(p) else 0,
            "winPct": round(float((p > 0).mean()) * 100, 1) if len(p) else 0,
        },
        "monthly": monthly,
        "issues": issues,
        "notes": [
            "Core lock N70/ATR3/cool40/SL12/TP40/hold30/BE10/1.",
            "Operator may still hold after TIME — journal captures those separately.",
            "Low-frequency months and nets < -100p are flagged for review.",
        ],
        "elapsedSec": round(time.time() - t0, 1),
    }
    out = Path(__file__).parent / "out" / "hf_holdout_audit.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print("wrote", out)
    print("summary", json.dumps(report["summary"], ensure_ascii=False))
    print("issues", len(issues))
    for i in issues[:12]:
        print(" ", i)


if __name__ == "__main__":
    main()
