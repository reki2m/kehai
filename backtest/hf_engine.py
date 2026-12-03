"""
High-frequency / alternative-logic research engine (M1, numba).

Goal metric: monthly net pips after GMO principal spread, entries only in
GMO principal hours (UTC 00:00-18:00 weekdays).  Train 2022-2024, holdout
2025-2026 (never used for selection).
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from numba import njit

ROOT = Path(__file__).parent
DATA = ROOT / "data" / "duka_desk5"
CACHE = ROOT / "data" / "hf_cache"

MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
PAIRS = ["USDJPY", "EURJPY", "EURUSD", "AUDJPY", "GBPJPY"]
PIP = {"USDJPY": 0.01, "EURJPY": 0.01, "EURUSD": 0.0001, "AUDJPY": 0.01, "GBPJPY": 0.01}
# GMO principal-hours spread (pips) — mirrors src/lib/filters.ts GMO_SPREAD_PRINCIPAL
SPREAD = {"USDJPY": 0.2, "EURJPY": 0.4, "EURUSD": 0.3, "AUDJPY": 0.5, "GBPJPY": 0.9}

# datetime64[M] counts months since 1970-01
M_2022_01 = (2022 - 1970) * 12
M_2025_01 = (2025 - 1970) * 12
M_END = (2026 - 1970) * 12 + 10  # 2026-11 inclusive


def load_pair(pair: str) -> dict[str, np.ndarray]:
    CACHE.mkdir(parents=True, exist_ok=True)
    f = CACHE / f"{pair}.npz"
    if f.exists():
        z = np.load(f)
        return {k: z[k] for k in z.files}
    by: dict[int, tuple] = {}
    for p in sorted(DATA.glob(f"{pair}_m1_*.json")):
        j = json.loads(p.read_text())
        rows = j if isinstance(j, list) else j.get("candles", [])
        for r in rows:
            by[int(r["time"])] = (
                float(r["open"]),
                float(r["high"]),
                float(r["low"]),
                float(r["close"]),
            )
    ts = np.array(sorted(by), dtype=np.int64)
    arr = np.array([by[int(t)] for t in ts], dtype=np.float64)
    out = {"t": ts, "o": arr[:, 0], "h": arr[:, 1], "l": arr[:, 2], "c": arr[:, 3]}
    np.savez_compressed(f, **out)
    return out


def month_index(t: np.ndarray) -> np.ndarray:
    return t.astype("datetime64[s]").astype("datetime64[M]").astype(np.int64)


def allowed_mask(t: np.ndarray) -> np.ndarray:
    days = t // 86400
    dow = (days + 3) % 7  # Mon=0
    tod = t % 86400
    return (dow < 5) & (tod < 18 * 3600)


# ---------------------------------------------------------------- indicators
@njit(cache=True)
def _rolling_max(x: np.ndarray, w: int) -> np.ndarray:
    n = len(x)
    out = np.full(n, np.nan)
    for i in range(w, n):
        m = x[i - w]
        for j in range(i - w + 1, i):
            if x[j] > m:
                m = x[j]
        out[i] = m
    return out


@njit(cache=True)
def _rolling_min(x: np.ndarray, w: int) -> np.ndarray:
    n = len(x)
    out = np.full(n, np.nan)
    for i in range(w, n):
        m = x[i - w]
        for j in range(i - w + 1, i):
            if x[j] < m:
                m = x[j]
        out[i] = m
    return out


@njit(cache=True)
def _ema(x: np.ndarray, span: int) -> np.ndarray:
    n = len(x)
    out = np.empty(n)
    a = 2.0 / (span + 1.0)
    out[0] = x[0]
    for i in range(1, n):
        out[i] = a * x[i] + (1 - a) * out[i - 1]
    return out


def rolling_mean(x: np.ndarray, w: int) -> np.ndarray:
    cs = np.cumsum(np.insert(x, 0, 0.0))
    out = np.full(len(x), np.nan)
    out[w - 1 :] = (cs[w:] - cs[:-w]) / w
    return out


def rolling_std(x: np.ndarray, w: int) -> np.ndarray:
    m = rolling_mean(x, w)
    m2 = rolling_mean(x * x, w)
    v = np.maximum(m2 - m * m, 0.0)
    return np.sqrt(v)


def features(d: dict[str, np.ndarray], pip: float) -> dict[str, np.ndarray]:
    o, h, l, c, t = d["o"], d["h"], d["l"], d["c"], d["t"]
    pc = np.roll(c, 1)
    pc[0] = c[0]
    tr = np.maximum(h - l, np.maximum(np.abs(h - pc), np.abs(l - pc)))
    atr = rolling_mean(tr, 14) / pip
    chg = np.diff(c, prepend=c[0])
    gain = np.where(chg > 0, chg, 0.0)
    loss = np.where(chg < 0, -chg, 0.0)
    ag = _ema(gain, 27)  # ~Wilder 14
    al = _ema(loss, 27)
    rsi = 100.0 - 100.0 / (1.0 + ag / np.maximum(al, 1e-12))
    return {"atr": atr, "rsi": rsi}


# ------------------------------------------------------------------ signals
@njit(cache=True)
def apply_cool(idx: np.ndarray, side: np.ndarray, cool: int):
    n = len(idx)
    keep_i = np.empty(n, dtype=np.int64)
    keep_s = np.empty(n, dtype=np.int8)
    m = 0
    last = -10_000_000
    for k in range(n):
        if idx[k] - last >= cool:
            keep_i[m] = idx[k]
            keep_s[m] = side[k]
            m += 1
            last = idx[k]
    return keep_i[:m], keep_s[:m]


def sig_from_masks(buy: np.ndarray, sell: np.ndarray, cool: int):
    bi = np.flatnonzero(buy)
    si = np.flatnonzero(sell)
    idx = np.concatenate([bi, si]).astype(np.int64)
    side = np.concatenate(
        [np.ones(len(bi), dtype=np.int8), -np.ones(len(si), dtype=np.int8)]
    )
    order = np.argsort(idx, kind="stable")
    idx, side = idx[order], side[order]
    if len(idx) == 0:
        return idx, side
    return apply_cool(idx, side, cool)


@njit(cache=True)
def orb_signals(
    t: np.ndarray,
    h: np.ndarray,
    l: np.ndarray,
    c: np.ndarray,
    start_min: int,
    range_min: int,
    window_min: int,
    mode: int,  # 1 = breakout, -1 = fade
):
    """One signal per day: opening range [start, start+R); first close beyond it within W."""
    n = len(t)
    idx = np.empty(n // 200 + 16, dtype=np.int64)
    side = np.empty(n // 200 + 16, dtype=np.int8)
    m = 0
    i = 0
    while i < n:
        day = t[i] // 86400
        tod_min = (t[i] % 86400) // 60
        if tod_min == start_min:
            # collect range
            hi = -1e18
            lo = 1e18
            j = i
            cnt = 0
            while j < n and t[j] // 86400 == day and (t[j] % 86400) // 60 < start_min + range_min:
                if h[j] > hi:
                    hi = h[j]
                if l[j] < lo:
                    lo = l[j]
                cnt += 1
                j += 1
            if cnt >= max(3, range_min // 3):
                k = j
                while k < n and t[k] // 86400 == day and (t[k] % 86400) // 60 < start_min + range_min + window_min:
                    if c[k] > hi:
                        if m < len(idx):
                            idx[m] = k
                            side[m] = mode
                            m += 1
                        break
                    if c[k] < lo:
                        if m < len(idx):
                            idx[m] = k
                            side[m] = -mode
                            m += 1
                        break
                    k += 1
            i = j
        else:
            i += 1
    return idx[:m], side[:m]


@njit(cache=True)
def slot_signals(t: np.ndarray, slot_min: int, direction: int):
    n = len(t)
    idx = np.empty(n // 1000 + 16, dtype=np.int64)
    m = 0
    for i in range(n):
        if (t[i] % 86400) // 60 == slot_min:
            dow = (t[i] // 86400 + 3) % 7
            if dow < 5 and m < len(idx):
                idx[m] = i
                m += 1
    side = np.full(m, direction, dtype=np.int8)
    return idx[:m], side


# ---------------------------------------------------------------- simulator
@njit(cache=True)
def simulate(
    o: np.ndarray,
    h: np.ndarray,
    l: np.ndarray,
    c: np.ndarray,
    t: np.ndarray,
    allowed: np.ndarray,
    sig_idx: np.ndarray,
    sig_side: np.ndarray,
    sl: float,
    tp: float,
    hold: int,
    pip: float,
    spread: float,
):
    """One position at a time. Entry = next bar open. SL checked before TP in the same bar."""
    n = len(o)
    m = len(sig_idx)
    pnl = np.empty(m)
    exit_i = np.empty(m, dtype=np.int64)
    cnt = 0
    busy = -1
    for k in range(m):
        si = sig_idx[k]
        if si <= busy or si + 1 >= n:
            continue
        if not allowed[si]:
            continue
        side = sig_side[k]
        entry = o[si + 1]
        stop = entry - side * sl * pip
        target = entry + side * tp * pip
        out = c[si + 1]
        ei = si + 1
        last = min(n - 1, si + 1 + hold)
        done = False
        for j in range(si + 1, last + 1):
            if j > si + 1 and t[j] - t[j - 1] > 600:
                out = c[j - 1]
                ei = j - 1
                done = True
                break
            if side == 1:
                if l[j] <= stop:
                    out = stop
                    ei = j
                    done = True
                    break
                if h[j] >= target:
                    out = target
                    ei = j
                    done = True
                    break
            else:
                if h[j] >= stop:
                    out = stop
                    ei = j
                    done = True
                    break
                if l[j] <= target:
                    out = target
                    ei = j
                    done = True
                    break
        if not done:
            out = c[last]
            ei = last
        pnl[cnt] = side * (out - entry) / pip - spread
        exit_i[cnt] = ei
        busy = ei
        cnt += 1
    return pnl[:cnt], exit_i[:cnt]


@njit(cache=True)
def simulate_full(
    o: np.ndarray,
    h: np.ndarray,
    l: np.ndarray,
    c: np.ndarray,
    t: np.ndarray,
    allowed: np.ndarray,
    sig_idx: np.ndarray,
    sig_side: np.ndarray,
    sl: float,
    tp: float,
    hold: int,
    pip: float,
    spread: float,
):
    """Same as simulate() but also returns entry index, side and exit reason (0 SL,1 TP,2 TIME,3 GAP)."""
    n = len(o)
    m = len(sig_idx)
    pnl = np.empty(m)
    exit_i = np.empty(m, dtype=np.int64)
    entry_i = np.empty(m, dtype=np.int64)
    sides = np.empty(m, dtype=np.int8)
    reason = np.empty(m, dtype=np.int8)
    cnt = 0
    busy = -1
    for k in range(m):
        si = sig_idx[k]
        if si <= busy or si + 1 >= n:
            continue
        if not allowed[si]:
            continue
        side = sig_side[k]
        entry = o[si + 1]
        stop = entry - side * sl * pip
        target = entry + side * tp * pip
        out = c[si + 1]
        ei = si + 1
        last = min(n - 1, si + 1 + hold)
        rs = 2
        done = False
        for j in range(si + 1, last + 1):
            if j > si + 1 and t[j] - t[j - 1] > 600:
                out = c[j - 1]
                ei = j - 1
                rs = 3
                done = True
                break
            if side == 1:
                if l[j] <= stop:
                    out = stop
                    ei = j
                    rs = 0
                    done = True
                    break
                if h[j] >= target:
                    out = target
                    ei = j
                    rs = 1
                    done = True
                    break
            else:
                if h[j] >= stop:
                    out = stop
                    ei = j
                    rs = 0
                    done = True
                    break
                if l[j] <= target:
                    out = target
                    ei = j
                    rs = 1
                    done = True
                    break
        if not done:
            out = c[last]
            ei = last
        pnl[cnt] = side * (out - entry) / pip - spread
        exit_i[cnt] = ei
        entry_i[cnt] = si + 1
        sides[cnt] = side
        reason[cnt] = rs
        busy = ei
        cnt += 1
    return pnl[:cnt], entry_i[:cnt], exit_i[:cnt], sides[:cnt], reason[:cnt]


@njit(cache=True)
def simulate_be(
    o: np.ndarray,
    h: np.ndarray,
    l: np.ndarray,
    c: np.ndarray,
    t: np.ndarray,
    allowed: np.ndarray,
    sig_idx: np.ndarray,
    sig_side: np.ndarray,
    sl: float,
    tp: float,
    hold: int,
    pip: float,
    spread: float,
    be_trig: float,
    be_lock: float,
    trail_gap: float,
    gap_sec: float = 600.0,
):
    """simulate_full + break-even lock (after be_trig favourable pips) and optional trailing
    stop (trail_gap pips behind the best price once armed; 0 = off). Arming applies from the NEXT bar."""
    n = len(o)
    m = len(sig_idx)
    pnl = np.empty(m)
    exit_i = np.empty(m, dtype=np.int64)
    entry_i = np.empty(m, dtype=np.int64)
    sides = np.empty(m, dtype=np.int8)
    reason = np.empty(m, dtype=np.int8)
    cnt = 0
    busy = -1
    for k in range(m):
        si = sig_idx[k]
        if si <= busy or si + 1 >= n:
            continue
        if not allowed[si]:
            continue
        side = sig_side[k]
        entry = o[si + 1]
        stop = entry - side * sl * pip
        target = entry + side * tp * pip
        out = c[si + 1]
        ei = si + 1
        last = min(n - 1, si + 1 + hold)
        rs = 2
        done = False
        armed = False
        best = entry
        for j in range(si + 1, last + 1):
            if j > si + 1 and t[j] - t[j - 1] > gap_sec:
                out = c[j - 1]
                ei = j - 1
                rs = 3
                done = True
                break
            if side == 1:
                if l[j] <= stop:
                    out = stop
                    ei = j
                    rs = 0
                    done = True
                    break
                if h[j] >= target:
                    out = target
                    ei = j
                    rs = 1
                    done = True
                    break
                if h[j] > best:
                    best = h[j]
            else:
                if h[j] >= stop:
                    out = stop
                    ei = j
                    rs = 0
                    done = True
                    break
                if l[j] <= target:
                    out = target
                    ei = j
                    rs = 1
                    done = True
                    break
                if l[j] < best:
                    best = l[j]
            fav = side * (best - entry) / pip
            if be_trig > 0 and fav >= be_trig:
                armed = True
                lock = entry + side * be_lock * pip
                if side == 1:
                    if lock > stop:
                        stop = lock
                else:
                    if lock < stop:
                        stop = lock
            if armed and trail_gap > 0:
                tr = best - side * trail_gap * pip
                if side == 1:
                    if tr > stop:
                        stop = tr
                else:
                    if tr < stop:
                        stop = tr
        if not done:
            out = c[last]
            ei = last
        pnl[cnt] = side * (out - entry) / pip - spread
        exit_i[cnt] = ei
        entry_i[cnt] = si + 1
        sides[cnt] = side
        reason[cnt] = rs
        busy = ei
        cnt += 1
    return pnl[:cnt], entry_i[:cnt], exit_i[:cnt], sides[:cnt], reason[:cnt]


@njit(cache=True)
def simulate_limit(
    o, h, l, c, t, allowed, sig_idx, sig_side,
    sl, tp, hold, pip, spread, be_trig, be_lock, off_pips, wait_bars, fill_pad,
):
    """BE exits with a LIMIT entry placed `off_pips` better than the signal close.
    Fill only if price trades through it within `wait_bars` (needs `fill_pad` extra pips for the
    ask side, i.e. conservative).  Entry = limit price. TP is not evaluated on the fill bar."""
    n = len(o)
    m = len(sig_idx)
    pnl = np.empty(m)
    exit_i = np.empty(m, dtype=np.int64)
    entry_i = np.empty(m, dtype=np.int64)
    cnt = 0
    busy = -1
    for k in range(m):
        si = sig_idx[k]
        if si <= busy or si + 1 >= n:
            continue
        if not allowed[si]:
            continue
        side = sig_side[k]
        lim = c[si] - side * off_pips * pip
        fj = -1
        for j in range(si + 1, min(n - 1, si + wait_bars) + 1):
            if t[j] - t[si] > wait_bars * 60 + 600:
                break
            if side == 1:
                if l[j] + fill_pad * pip <= lim:
                    fj = j
                    break
            else:
                if h[j] - fill_pad * pip >= lim:
                    fj = j
                    break
        if fj < 0:
            continue
        entry = lim
        if side == 1 and o[fj] + fill_pad * pip < lim:
            entry = o[fj]
        if side == -1 and o[fj] - fill_pad * pip > lim:
            entry = o[fj]
        stop = entry - side * sl * pip
        target = entry + side * tp * pip
        last = min(n - 1, fj + hold)
        out = c[last]
        ei = last
        best = entry
        done = False
        for j in range(fj, last + 1):
            if j > fj and t[j] - t[j - 1] > 600:
                out = c[j - 1]
                ei = j - 1
                done = True
                break
            if side == 1:
                if l[j] <= stop:
                    out = stop
                    ei = j
                    done = True
                    break
                if j > fj and h[j] >= target:
                    out = target
                    ei = j
                    done = True
                    break
                if j > fj and h[j] > best:
                    best = h[j]
            else:
                if h[j] >= stop:
                    out = stop
                    ei = j
                    done = True
                    break
                if j > fj and l[j] <= target:
                    out = target
                    ei = j
                    done = True
                    break
                if j > fj and l[j] < best:
                    best = l[j]
            if be_trig > 0 and side * (best - entry) / pip >= be_trig:
                lock = entry + side * be_lock * pip
                if side == 1:
                    if lock > stop:
                        stop = lock
                else:
                    if lock < stop:
                        stop = lock
        if not done:
            out = c[last]
            ei = last
        pnl[cnt] = side * (out - entry) / pip - spread
        exit_i[cnt] = ei
        entry_i[cnt] = fj
        busy = ei
        cnt += 1
    return pnl[:cnt], entry_i[:cnt], exit_i[:cnt]


def monthly(pnl: np.ndarray, exit_i: np.ndarray, mon: np.ndarray, lo: int, hi: int):
    """Return per-month net array for months lo..hi inclusive."""
    nm = hi - lo + 1
    if len(pnl) == 0:
        return np.zeros(nm), 0
    mm = mon[exit_i] - lo
    sel = (mm >= 0) & (mm < nm)
    net = np.bincount(mm[sel], weights=pnl[sel], minlength=nm)
    return net, int(sel.sum())
