#!/usr/bin/env python3
"""
USDJPY Donchian-fade refinement on 2020-01..2026-11 (M1).

- Extra cost (default +0.1p/trade) on top of GMO 0.2 spread -> conservative.
- Signal-quality filters so a manual trader can skip most signals:
  breakout depth in ATR units, RSI extreme, UTC-hour exclusion, cooldown.
- Keeps every config's monthly series so selection / walk-forward is done after.

Run: python3 backtest/hf_donchian_refine.py [--extra 0.1]
Out: backtest/out/hf_donchian_refine.npz  (+ printed analysis)
"""
from __future__ import annotations

import argparse
import sys
import time
from itertools import product
from multiprocessing import Pool
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import hf_engine as E  # noqa: E402

PAIR = "USDJPY"
M0 = (2020 - 1970) * 12  # 2020-01
M1 = E.M_END  # 2026-11
NM = M1 - M0 + 1

NS = [30, 40, 50, 60, 80]
ATR_MINS = [1.0, 1.6, 2.0]
COOLS = [5, 15]
DEPTHS = [0.0, 0.3, 0.7, 1.2]
RSIS = [0, 70]
HOURS = {"all": (), "no0_12": (0, 12)}
SLS = [10, 12, 16, 20]
TPS = [20, 30, 40]
HOLDS = [20, 30, 45, 60]

G = {}


def init(extra: float):
    d = E.load_pair(PAIR)
    t, o, h, l, c = d["t"], d["o"], d["h"], d["l"], d["c"]
    f = E.features(d, E.PIP[PAIR])
    G.update(
        d=d,
        t=t,
        o=o,
        h=h,
        l=l,
        c=c,
        allowed=E.allowed_mask(t),
        mon=E.month_index(t),
        atr=f["atr"],
        rsi=f["rsi"],
        hour=(t % 86400) // 3600,
        extra=extra,
    )


def work(args):
    N, atr_min = args
    t, o, h, l, c = G["t"], G["o"], G["h"], G["l"], G["c"]
    atr, rsi, hour = G["atr"], G["rsi"], G["hour"]
    pip = E.PIP[PAIR]
    spread = E.SPREAD[PAIR] + G["extra"]
    hh = E._rolling_max(h, N)
    ll = E._rolling_min(l, N)
    a = np.maximum(atr, 0.3)
    depth_sell = (c - hh) / pip / a  # above channel -> fade SELL
    depth_buy = (ll - c) / pip / a  # below channel -> fade BUY
    base_ok = atr >= atr_min
    out = []
    for cool, depth, rsi_th, (hname, hex_) in product(COOLS, DEPTHS, RSIS, HOURS.items()):
        sell = base_ok & (c > hh) & (depth_sell >= depth)
        buy = base_ok & (c < ll) & (depth_buy >= depth)
        if rsi_th:
            sell &= rsi >= rsi_th
            buy &= rsi <= 100 - rsi_th
        if hex_:
            hm = np.isin(hour, hex_)
            sell &= ~hm
            buy &= ~hm
        idx, side = E.sig_from_masks(buy, sell, cool)
        if len(idx) < 200:
            continue
        for sl, tp, hold in product(SLS, TPS, HOLDS):
            pnl, ei = E.simulate(
                o, h, l, c, t, G["allowed"], idx, side, float(sl), float(tp), int(hold), pip, spread
            )
            if len(pnl) < 200:
                continue
            net, n = E.monthly(pnl, ei, G["mon"], M0, M1)
            cnt = np.bincount((G["mon"][ei] - M0).clip(0, NM - 1), minlength=NM).astype(np.int32)
            out.append(
                (
                    dict(N=N, atr_min=atr_min, cool=cool, depth=depth, rsi=rsi_th, hours=hname, sl=sl, tp=tp, hold=hold),
                    net.astype(np.float32),
                    cnt,
                )
            )
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--extra", type=float, default=0.1)
    ap.add_argument("--procs", type=int, default=4)
    ap.add_argument("--n", default=None)
    ap.add_argument("--atr", default=None)
    ap.add_argument("--depth", default=None)
    ap.add_argument("--cool", default=None)
    ap.add_argument("--rsi", default=None)
    ap.add_argument("--sl", default=None)
    ap.add_argument("--tp", default=None)
    ap.add_argument("--hold", default=None)
    ap.add_argument("--out", default="hf_donchian_refine.npz")
    args = ap.parse_args()
    g = globals()

    def lst(v, cast):
        return [cast(x) for x in v.split(",")]

    if args.n: g["NS"] = lst(args.n, int)
    if args.atr: g["ATR_MINS"] = lst(args.atr, float)
    if args.depth: g["DEPTHS"] = lst(args.depth, float)
    if args.cool: g["COOLS"] = lst(args.cool, int)
    if args.rsi: g["RSIS"] = lst(args.rsi, int)
    if args.sl: g["SLS"] = lst(args.sl, int)
    if args.tp: g["TPS"] = lst(args.tp, int)
    if args.hold: g["HOLDS"] = lst(args.hold, int)
    E.load_pair(PAIR)  # build cache once
    t0 = time.time()
    jobs = list(product(NS, ATR_MINS))
    with Pool(args.procs, initializer=init, initargs=(args.extra,)) as pool:
        parts = pool.map(work, jobs)
    flat = [x for p in parts for x in p]
    params = [x[0] for x in flat]
    nets = np.stack([x[1] for x in flat])
    cnts = np.stack([x[2] for x in flat])
    out = Path(__file__).parent / "out" / args.out
    np.savez_compressed(out, nets=nets, cnts=cnts, params=np.array([str(p) for p in params]), extra=args.extra, m0=M0)
    print(f"configs={len(params)} months={NM} {time.time()-t0:.0f}s -> {out}")


if __name__ == "__main__":
    main()
