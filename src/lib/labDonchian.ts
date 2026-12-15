/**
 * Lab shadow strategy — USDJPY Donchian fade (M1).
 *
 * Mirrors backtest/hf_engine.py + hf_donchian_final.py exactly:
 *  - signal at bar close: close beyond the PRIOR N bars' high/low -> fade
 *      (below the low → BUY, above the high → SELL)
 *  - gates: ATR14(M1, simple mean TR) >= atrMin, skip UTC hours in excludeUtcHours,
 *      cooldown applied to gated signals, entries only in GMO principal hours
 *      (weekday, UTC 00:00–18:00)
 *  - entry = next bar open; SL checked before TP inside a bar; time exit at
 *      the close of bar (entry + hold); gap (> 600s) exits at the previous close
 *  - break-even lock: once the best price is >= beTrig pips in favour (checked at the
 *      end of each bar), the stop moves to entry + beLock pips from the NEXT bar
 *  - one position at a time; cost = spread pips per trade
 *
 * Research lock (hf_optimal_lock2, train 2022–24 / holdout 2025–26, BE exits, GMO 0.2p):
 *   N70 · ATR≥3.0 · cool40 · skip UTC 0/1/12 · SL12 / TP40 / hold30 · be 10/1
 *   holdout ≈ +96p/mo · worst ≈ −37p · ≈5.0 trades/day (target ~70–100p · ~5.6/day).
 * Shadow/lab only; never wired to real entries.
 */

import type { Candle } from './marketData'

export interface DonchianSpec {
  n: number
  atrMin: number
  cool: number
  excludeUtcHours: readonly number[]
  sl: number
  tp: number
  hold: number
  /** Favourable pips that arm the break-even lock (0 = off). */
  beTrig: number
  /** Pips above/below entry the stop moves to once armed. */
  beLock: number
  /** Round-trip cost in pips (GMO principal 0.2). */
  spreadPips: number
  /** Stop taking new trades after this JST-day net loss (pips). null = off. */
  dayLossCap: number | null
  pip: number
  /**
   * Standby band (pips): when distance to the channel edge is ≤ this and gates
   * are green, the lab is in 待機 (approach) — announce, do not enter yet.
   */
  standbyPips: number
}

export const LAB_DONCHIAN_SPEC: DonchianSpec = {
  n: 70,
  atrMin: 3.0,
  cool: 40,
  excludeUtcHours: [0, 1, 12],
  sl: 12,
  tp: 40,
  hold: 30,
  beTrig: 10,
  beLock: 1,
  spreadPips: 0.2,
  dayLossCap: 96,
  pip: 0.01,
  standbyPips: 4,
}

export type DonchianSide = 'BUY' | 'SELL'
export type DonchianExit = 'SL' | 'TP' | 'TIME' | 'GAP'

export interface DonchianSignal {
  index: number
  time: number
  side: DonchianSide
}

export interface DonchianTrade {
  signalTime: number
  entryTime: number
  exitTime: number
  side: DonchianSide
  entry: number
  exit: number
  reason: DonchianExit
  grossPips: number
  netPips: number
}

export interface DonchianOpen {
  signalTime: number
  entryTime: number
  side: DonchianSide
  entry: number
  stop: number
  target: number
  floatingPips: number
  barsHeld: number
  barsLeft: number
  /** True once the break-even lock has moved the stop. */
  beArmed: boolean
}

export interface DonchianPending {
  time: number
  side: DonchianSide
  refPrice: number
  stop: number
  target: number
}

export interface DonchianStatus {
  atrPips: number | null
  atrOk: boolean
  hourOk: boolean
  sessionOk: boolean
  channelHigh: number | null
  channelLow: number | null
  /** Pips until a SELL fade triggers (price must close above the channel high). */
  toSellPips: number | null
  /** Pips until a BUY fade triggers (price must close below the channel low). */
  toBuyPips: number | null
}

export interface DonchianRun {
  signals: DonchianSignal[]
  trades: DonchianTrade[]
  open: DonchianOpen | null
  pending: DonchianPending | null
  status: DonchianStatus
}

/** Approach-standby: near a channel edge, gates OK, no live signal/position. */
export interface LabStandby {
  side: DonchianSide
  remainPips: number
}

/**
 * Peak-style READY for Donchian: price is within `standbyPips` of a fade trigger.
 * Prefer the nearer edge when both qualify.
 */
export function labStandby(
  run: Pick<DonchianRun, 'open' | 'pending' | 'status'>,
  spec: DonchianSpec = LAB_DONCHIAN_SPEC,
): LabStandby | null {
  if (run.open || run.pending) return null
  const st = run.status
  if (!st.atrOk || !st.hourOk || !st.sessionOk) return null
  const band = spec.standbyPips
  if (!(band > 0)) return null
  const sell =
    st.toSellPips != null && st.toSellPips >= 0 && st.toSellPips <= band
      ? st.toSellPips
      : null
  const buy =
    st.toBuyPips != null && st.toBuyPips >= 0 && st.toBuyPips <= band
      ? st.toBuyPips
      : null
  if (sell == null && buy == null) return null
  if (sell != null && (buy == null || sell <= buy)) {
    return { side: 'SELL', remainPips: sell }
  }
  return { side: 'BUY', remainPips: buy! }
}

const MIN = 60
/** ATR is a mean of 0.001-step ranges: ties at exactly atrMin count as passing. */
const ATR_EPS = 1e-6

export function isPrincipalHours(timeSec: number): boolean {
  const dow = (Math.floor(timeSec / 86400) + 3) % 7 // Mon = 0
  const tod = ((timeSec % 86400) + 86400) % 86400
  return dow < 5 && tod < 18 * 3600
}

function utcHour(timeSec: number): number {
  return Math.floor((((timeSec % 86400) + 86400) % 86400) / 3600)
}

export function jstDayIndex(timeSec: number): number {
  return Math.floor((timeSec + 9 * 3600) / 86400)
}

/** Simple rolling mean of true range (pips). NaN until 14 bars exist. */
export function atrPipsSeries(candles: Candle[], pip: number, w = 14): number[] {
  const n = candles.length
  const out = new Array<number>(n).fill(Number.NaN)
  const tr = new Array<number>(n)
  for (let i = 0; i < n; i++) {
    const c = candles[i]!
    const pc = i === 0 ? c.close : candles[i - 1]!.close
    tr[i] = Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc))
  }
  let sum = 0
  for (let i = 0; i < n; i++) {
    sum += tr[i]!
    if (i >= w) sum -= tr[i - w]!
    if (i >= w - 1) out[i] = sum / w / pip
  }
  return out
}

export function donchianSignals(candles: Candle[], spec: DonchianSpec): DonchianSignal[] {
  const n = candles.length
  const atr = atrPipsSeries(candles, spec.pip)
  const out: DonchianSignal[] = []
  let last = -10_000_000
  for (let i = spec.n; i < n; i++) {
    const a = atr[i]!
    if (!(a + ATR_EPS >= spec.atrMin)) continue
    const c = candles[i]!
    if (spec.excludeUtcHours.includes(utcHour(c.time))) continue
    let hh = -Infinity
    let ll = Infinity
    for (let j = i - spec.n; j < i; j++) {
      const b = candles[j]!
      if (b.high > hh) hh = b.high
      if (b.low < ll) ll = b.low
    }
    let side: DonchianSide | null = null
    if (c.close > hh) side = 'SELL'
    else if (c.close < ll) side = 'BUY'
    if (!side) continue
    if (i - last < spec.cool) continue
    out.push({ index: i, time: c.time, side })
    last = i
  }
  return out
}

/**
 * Run the full strategy over a candle window.
 * `open` = trade whose exit is not yet decided; `pending` = signal on the last bar.
 */
export function runDonchian(
  candles: Candle[],
  spec: DonchianSpec = LAB_DONCHIAN_SPEC,
): DonchianRun {
  const n = candles.length
  const signals = donchianSignals(candles, spec)
  const trades: DonchianTrade[] = []
  let open: DonchianOpen | null = null
  let pending: DonchianPending | null = null
  let busy = -1
  let dayKey = Number.NaN
  let dayNet = 0

  for (const sig of signals) {
    const si = sig.index
    if (si <= busy) continue
    if (!isPrincipalHours(sig.time)) continue

    if (si + 1 >= n) {
      const ref = candles[si]!.close
      const dir = sig.side === 'BUY' ? 1 : -1
      pending = {
        time: sig.time,
        side: sig.side,
        refPrice: ref,
        stop: ref - dir * spec.sl * spec.pip,
        target: ref + dir * spec.tp * spec.pip,
      }
      continue
    }

    if (spec.dayLossCap != null) {
      const dk = jstDayIndex(candles[si + 1]!.time)
      if (dk !== dayKey) {
        dayKey = dk
        dayNet = 0
      }
      if (dayNet <= -spec.dayLossCap) continue
    }

    const dir = sig.side === 'BUY' ? 1 : -1
    const entryBar = candles[si + 1]!
    const entry = entryBar.open
    let stop = entry - dir * spec.sl * spec.pip
    const target = entry + dir * spec.tp * spec.pip
    let best = entry
    let beArmed = false
    const lastIdx = Math.min(n - 1, si + 1 + spec.hold)
    let exitPx = candles[lastIdx]!.close
    let exitIdx = lastIdx
    let reason: DonchianExit = 'TIME'
    let decided = false
    for (let j = si + 1; j <= lastIdx; j++) {
      const b = candles[j]!
      if (j > si + 1 && b.time - candles[j - 1]!.time > 10 * MIN) {
        exitPx = candles[j - 1]!.close
        exitIdx = j - 1
        reason = 'GAP'
        decided = true
        break
      }
      if (dir === 1) {
        if (b.low <= stop) {
          exitPx = stop
          exitIdx = j
          reason = 'SL'
          decided = true
          break
        }
        if (b.high >= target) {
          exitPx = target
          exitIdx = j
          reason = 'TP'
          decided = true
          break
        }
        if (b.high > best) best = b.high
      } else {
        if (b.high >= stop) {
          exitPx = stop
          exitIdx = j
          reason = 'SL'
          decided = true
          break
        }
        if (b.low <= target) {
          exitPx = target
          exitIdx = j
          reason = 'TP'
          decided = true
          break
        }
        if (b.low < best) best = b.low
      }
      if (spec.beTrig > 0 && (dir * (best - entry)) / spec.pip >= spec.beTrig) {
        const lock = entry + dir * spec.beLock * spec.pip
        stop = dir === 1 ? Math.max(stop, lock) : Math.min(stop, lock)
        beArmed = true
      }
    }

    const reachedTimeExit = si + 1 + spec.hold <= n - 1
    if (!decided && !reachedTimeExit) {
      const lastClose = candles[n - 1]!.close
      open = {
        signalTime: sig.time,
        entryTime: entryBar.time,
        side: sig.side,
        entry,
        stop,
        target,
        floatingPips: Math.round((dir * (lastClose - entry)) / spec.pip * 10) / 10,
        barsHeld: n - 1 - si,
        barsLeft: Math.max(0, si + 1 + spec.hold - (n - 1)),
        beArmed,
      }
      busy = n - 1
      continue
    }

    const gross = (dir * (exitPx - entry)) / spec.pip
    const net = gross - spec.spreadPips
    trades.push({
      signalTime: sig.time,
      entryTime: entryBar.time,
      exitTime: candles[exitIdx]!.time,
      side: sig.side,
      entry,
      exit: exitPx,
      reason,
      grossPips: Math.round(gross * 1000) / 1000,
      netPips: Math.round(net * 1000) / 1000,
    })
    busy = exitIdx
    if (spec.dayLossCap != null) dayNet += net
  }

  const status = donchianStatus(candles, spec)
  return { signals, trades, open, pending, status }
}

export function donchianStatus(candles: Candle[], spec: DonchianSpec): DonchianStatus {
  const n = candles.length
  const empty: DonchianStatus = {
    atrPips: null,
    atrOk: false,
    hourOk: false,
    sessionOk: false,
    channelHigh: null,
    channelLow: null,
    toSellPips: null,
    toBuyPips: null,
  }
  if (n <= spec.n + 1) return empty
  const last = candles[n - 1]!
  const atr = atrPipsSeries(candles, spec.pip)[n - 1]!
  let hh = -Infinity
  let ll = Infinity
  for (let j = n - spec.n; j < n; j++) {
    const b = candles[j]!
    if (b.high > hh) hh = b.high
    if (b.low < ll) ll = b.low
  }
  return {
    atrPips: Number.isFinite(atr) ? Math.round(atr * 100) / 100 : null,
    atrOk: Number.isFinite(atr) && atr + ATR_EPS >= spec.atrMin,
    hourOk: !spec.excludeUtcHours.includes(utcHour(last.time)),
    sessionOk: isPrincipalHours(last.time),
    channelHigh: hh,
    channelLow: ll,
    toSellPips: Math.round(((hh - last.close) / spec.pip) * 10) / 10,
    toBuyPips: Math.round(((last.close - ll) / spec.pip) * 10) / 10,
  }
}

export interface LabOrderCard {
  sideJa: '買い' | '売り'
  /** Reference price (signal-bar close ≈ next open). */
  ref: number
  stop: number
  /** Price where the break-even lock arms (move the stop once touched). */
  beTrigger: number
  /** Price the stop moves to after arming (entry ± beLock pips). */
  beLockPrice: number
  target: number
  /** Latest time to flatten (unix sec) = entry bar + hold minutes. */
  exitBy: number
}

/** Everything the operator needs to place the order by hand. */
export function labOrderCard(
  side: DonchianSide,
  ref: number,
  entryBarTime: number,
  spec: DonchianSpec = LAB_DONCHIAN_SPEC,
): LabOrderCard {
  const dir = side === 'BUY' ? 1 : -1
  return {
    sideJa: side === 'BUY' ? '買い' : '売り',
    ref,
    stop: ref - dir * spec.sl * spec.pip,
    beTrigger: ref + dir * spec.beTrig * spec.pip,
    beLockPrice: ref + dir * spec.beLock * spec.pip,
    target: ref + dir * spec.tp * spec.pip,
    exitBy: entryBarTime + spec.hold * 60,
  }
}
