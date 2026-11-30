/**
 * Context-only assets for USDJPY scalp — never trade these.
 * Show charts while short-horizon returns look related to USDJPY,
 * or when the driver itself is moving hard (mover rail, no overlap).
 */
import type { Candle } from './marketData'
import { isDeskCorePair } from './deskCore'
import { getPair, type PairId } from './pairs'

/** Watch-only context drivers. Not trade targets. */
export const CONTEXT_WATCH_IDS: PairId[] = [
  'USOIL',
  'NIKKEI',
  'DOW',
  'NASDAQ',
  'SOX',
  'BTC',
  'VIX',
  'DXY',
  'US10Y',
  'XAU',
]

export function isContextOnly(id: PairId): boolean {
  return CONTEXT_WATCH_IDS.includes(id)
}

/** Trade targets = desk core pairs only (Peak filters always apply). */
export function isTradeablePair(id: PairId): boolean {
  return isDeskCorePair(id)
}

export interface ContextLink {
  id: PairId
  label: string
  /** Pearson corr of aligned 1m returns (−1…+1). */
  corr: number
  /** Absolute corr used for gates. */
  absCorr: number
  /** True while related chart should be visible. */
  active: boolean
  /**
   * True while a big short-horizon move chart should show.
   * Mutually exclusive with `active` for chart display (related wins).
   */
  mover: boolean
  /** Driver % change over the corr window. */
  changePct: number
  /** Short-horizon range % used for mover gate. */
  movePct: number
  /** USDJPY pips over the same window. */
  usdjpyPips: number
  reason: string
  sample: number
}

export interface ContextWatchState {
  links: ContextLink[]
  /** Currently related (active) ids. */
  activeIds: PairId[]
  /** Big movers not already related. */
  moverIds: PairId[]
  at: number
}

const ENTER_CORR = 0.48
const HOLD_CORR = 0.28
const MIN_SAMPLES = 24
/** Ignore dead markets — need some USDJPY travel. */
const MIN_USDJPY_PIPS = 6
/** Or driver must have moved. */
const MIN_DRIVER_PCT = 0.12

/** Bars for mover range (1m) — speak as「5分で◯.◯%」. */
export const MOVE_BARS = 5
/** Enter / hold thresholds (% of mid range). Tuned for the 5m window. */
const MOVE_ENTER: Record<PairId, number> = {
  USDJPY: 0.12,
  EURUSD: 0.1,
  GBPJPY: 0.15,
  EURJPY: 0.15,
  AUDJPY: 0.15,
  AUDUSD: 0.1,
  USDCHF: 0.08,
  GBPUSD: 0.1,
  NZDUSD: 0.1,
  CADJPY: 0.15,
  EURGBP: 0.08,
  USOIL: 0.28,
  NIKKEI: 0.22,
  DOW: 0.2,
  NASDAQ: 0.22,
  SOX: 0.35,
  BTC: 0.45,
  VIX: 1.4,
  DXY: 0.08,
  US10Y: 0.55,
  XAU: 0.22,
}

function moveHold(id: PairId): number {
  return MOVE_ENTER[id]! * 0.62
}

function returnsFromCloses(closes: number[]): number[] {
  const out: number[] = []
  for (let i = 1; i < closes.length; i++) {
    const a = closes[i - 1]!
    const b = closes[i]!
    if (!(a > 0) || !(b > 0)) continue
    out.push((b - a) / a)
  }
  return out
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length)
  if (n < MIN_SAMPLES) return null
  let sx = 0
  let sy = 0
  for (let i = 0; i < n; i++) {
    sx += xs[i]!
    sy += ys[i]!
  }
  const mx = sx / n
  const my = sy / n
  let num = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < n; i++) {
    const ax = xs[i]! - mx
    const ay = ys[i]! - my
    num += ax * ay
    dx += ax * ax
    dy += ay * ay
  }
  if (dx <= 0 || dy <= 0) return null
  return num / Math.sqrt(dx * dy)
}

/** Align two series by unix minute, take last `bars` overlapping closes. */
export function alignCloses(
  a: Candle[],
  b: Candle[],
  bars = 60,
): { a: number[]; b: number[]; times: number[] } {
  const mapB = new Map(b.map((c) => [c.time, c.close]))
  const times: number[] = []
  const ca: number[] = []
  const cb: number[] = []
  for (let i = a.length - 1; i >= 0 && times.length < bars; i--) {
    const c = a[i]!
    const v = mapB.get(c.time)
    if (v == null || !Number.isFinite(v) || !Number.isFinite(c.close)) continue
    times.push(c.time)
    ca.push(c.close)
    cb.push(v)
  }
  times.reverse()
  ca.reverse()
  cb.reverse()
  return { a: ca, b: cb, times }
}

function pctSpan(closes: number[]): number {
  if (closes.length < 2) return 0
  const first = closes[0]!
  const last = closes[closes.length - 1]!
  if (!(first > 0)) return 0
  return ((last - first) / first) * 100
}

function pipSpan(closes: number[], pip: number): number {
  if (closes.length < 2 || !(pip > 0)) return 0
  return Math.abs(closes[closes.length - 1]! - closes[0]!) / pip
}

/** High–low range % over last N bars (spike-aware). */
export function rangeMovePct(candles: Candle[], bars = MOVE_BARS): number {
  if (candles.length < 5) return 0
  const slice = candles.slice(-Math.min(bars, candles.length))
  let hi = -Infinity
  let lo = Infinity
  for (const c of slice) {
    const h = Number.isFinite(c.high) ? c.high : c.close
    const l = Number.isFinite(c.low) ? c.low : c.close
    if (Number.isFinite(h)) hi = Math.max(hi, h)
    if (Number.isFinite(l)) lo = Math.min(lo, l)
  }
  if (!(hi > lo) || !(hi > 0) || !(lo > 0)) return 0
  const mid = (hi + lo) / 2
  return ((hi - lo) / mid) * 100
}

/**
 * Decide whether a context asset should show charts next to USDJPY.
 * Uses hysteresis so charts don't flicker on/off every poll.
 */
export function evaluateContextLink(
  usdjpy: Candle[],
  driver: Candle[],
  id: PairId,
  wasActive: boolean,
  wasMover: boolean,
  windowBars = 55,
): ContextLink {
  const label = getPair(id).label
  const movePctRaw = rangeMovePct(driver, MOVE_BARS)
  const empty: ContextLink = {
    id,
    label,
    corr: 0,
    absCorr: 0,
    active: false,
    mover: false,
    changePct: 0,
    movePct: Math.round(movePctRaw * 100) / 100,
    usdjpyPips: 0,
    reason: 'データ不足',
    sample: 0,
  }
  // US10Y etc. can be sparse on 1m; allow slightly thinner series.
  if (usdjpy.length < 30 || driver.length < 30) return empty

  const aligned = alignCloses(usdjpy, driver, windowBars)
  if (aligned.a.length < MIN_SAMPLES + 1) return empty

  const ra = returnsFromCloses(aligned.a)
  const rb = returnsFromCloses(aligned.b)
  const corr = pearson(ra, rb)
  if (corr == null) {
    return { ...empty, reason: '相関計算不可', sample: ra.length }
  }

  const absCorr = Math.abs(corr)
  const changePct = pctSpan(aligned.b)
  const usdjpyPips = pipSpan(aligned.a, getPair('USDJPY').pip)
  const moved =
    usdjpyPips >= MIN_USDJPY_PIPS || Math.abs(changePct) >= MIN_DRIVER_PCT

  let active = wasActive
  let reason: string
  if (!moved) {
    active = false
    reason = '値動きが薄い（監視のみ）'
  } else if (!wasActive && absCorr >= ENTER_CORR) {
    active = true
    reason =
      corr >= 0
        ? `同方向相関 ${corr.toFixed(2)}`
        : `逆方向相関 ${corr.toFixed(2)}（関連）`
  } else if (wasActive && absCorr >= HOLD_CORR) {
    active = true
    reason =
      corr >= 0
        ? `同方向維持 ${corr.toFixed(2)}`
        : `逆方向維持 ${corr.toFixed(2)}`
  } else if (wasActive && absCorr < HOLD_CORR) {
    active = false
    reason = `関連終了 · 相関 ${corr.toFixed(2)}`
  } else {
    active = false
    reason = `関連弱 · 相関 ${corr.toFixed(2)}`
  }

  const enter = MOVE_ENTER[id] ?? 0.4
  const hold = moveHold(id)
  let mover = wasMover
  if (!wasMover && movePctRaw >= enter) mover = true
  else if (wasMover && movePctRaw < hold) mover = false
  // Related chart wins — never double-show.
  if (active) mover = false
  else if (mover) {
    reason = `急変動 ${movePctRaw.toFixed(2)}%（${MOVE_BARS}分幅）`
  }

  return {
    id,
    label,
    corr: Math.round(corr * 100) / 100,
    absCorr: Math.round(absCorr * 100) / 100,
    active,
    mover,
    changePct: Math.round(changePct * 100) / 100,
    movePct: Math.round(movePctRaw * 100) / 100,
    usdjpyPips: Math.round(usdjpyPips * 10) / 10,
    reason,
    sample: ra.length,
  }
}

export function evaluateContextWatch(
  usdjpy: Candle[],
  series: Partial<Record<PairId, Candle[]>>,
  prevActive: ReadonlySet<PairId> = new Set(),
  prevMovers: ReadonlySet<PairId> = new Set(),
): ContextWatchState {
  const links = CONTEXT_WATCH_IDS.map((id) =>
    evaluateContextLink(
      usdjpy,
      series[id] ?? [],
      id,
      prevActive.has(id),
      prevMovers.has(id),
    ),
  )
  return {
    links,
    activeIds: links.filter((l) => l.active).map((l) => l.id),
    moverIds: links.filter((l) => l.mover).map((l) => l.id),
    at: Math.floor(Date.now() / 1000),
  }
}
