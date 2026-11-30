/**
 * Peak Drive desk-4 book: per-pair sims + daily correlation + combined PnL.
 * Window: 2026-08-01 → 2026-10-31 (aligned with USDJPY Dukascopy months).
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'fs'
import { atr } from '../src/lib/indicators.ts'
import type { Candle } from '../src/lib/marketData.ts'
import { getPair, type PairId } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { simulateHistTrades, type HistTrade } from '../src/lib/histTrades.ts'
import { SIMPLE } from '../src/lib/simpleSignal.ts'

const PAIR_IDS: PairId[] = [
  'USDJPY',
  'EURJPY',
  'EURUSD',
  'AUDJPY',
  'GBPJPY',
]

const S = SIMPLE as any
S.slPips = 12
S.tpPips = 24
S.useFixedRisk = true
S.slMin = 12
S.slMax = 12
S.tpMin = 24
S.tpMax = 24
S.maxHoldBars = 90

function loadCandles(path: string): Candle[] {
  const j = JSON.parse(readFileSync(path, 'utf8'))
  const arr = Array.isArray(j) ? j : j.candles
  const by = new Map<number, Candle>()
  for (const c of arr) {
    by.set(c.time, {
      time: c.time,
      open: +c.open,
      high: +c.high,
      low: +c.low,
      close: +c.close,
      volume: +(c.volume ?? 0),
    })
  }
  return [...by.values()].sort((a, b) => a.time - b.time)
}

function loadGlob(paths: string[]): Candle[] {
  const by = new Map<number, Candle>()
  for (const p of paths) {
    if (!existsSync(p)) continue
    for (const c of loadCandles(p)) by.set(c.time, c)
  }
  return [...by.values()].sort((a, b) => a.time - b.time)
}

function jstDay(t: number): string {
  return new Date(t * 1000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Tokyo',
  })
}

function jstStamp(t: number): string {
  return new Date(t * 1000).toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' })
}

function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length)
  if (n < 3) return 0
  let sx = 0
  let sy = 0
  for (let i = 0; i < n; i++) {
    sx += a[i]!
    sy += b[i]!
  }
  const mx = sx / n
  const my = sy / n
  let num = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < n; i++) {
    const x = a[i]! - mx
    const y = b[i]! - my
    num += x * y
    dx += x * x
    dy += y * y
  }
  if (dx <= 0 || dy <= 0) return 0
  return num / Math.sqrt(dx * dy)
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return 0
  const m = xs.reduce((s, v) => s + v, 0) / xs.length
  const v = xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)
  return Math.sqrt(v)
}

function pathsFor(pairId: PairId): string[] {
  if (pairId === 'USDJPY') {
    return [
      'backtest/data/usdjpy_m1_dukascopy_2026aug.json',
      'backtest/data/usdjpy_m1_dukascopy_2026sep.json',
      'backtest/data/usdjpy_m1_dukascopy_2026oct.json',
    ]
  }
  const dir = 'backtest/data/duka_desk4'
  return ['2026aug', '2026sep', '2026oct'].map(
    (m) => `${dir}/${pairId}_m1_${m}.json`,
  )
}

function dailyPnl(trades: HistTrade[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of trades) {
    const d = jstDay(t.exitTime)
    m.set(d, (m.get(d) ?? 0) + t.pnlPips)
  }
  return m
}

function runPair(pairId: PairId) {
  const candles = loadGlob(pathsFor(pairId))
  if (candles.length < 500) {
    return {
      pairId,
      ok: false as const,
      bars: candles.length,
      missing: pathsFor(pairId).filter((p) => !existsSync(p)),
    }
  }
  const pair = getPair(pairId)
  const from = candles[200]!.time
  const sigs = listHistoricalSignals(candles, pair, from)
  const sum = simulateHistTrades(candles, sigs, pair)
  const dailyMap = dailyPnl(sum.trades)
  const a = atr(candles, 14)
  const atrP =
    a.length > 0
      ? a.reduce((s, x) => s + x.value / pair.pip, 0) / a.length
      : 0
  return {
    pairId,
    ok: true as const,
    label: pair.label,
    from: jstStamp(candles[0]!.time),
    to: jstStamp(candles[candles.length - 1]!.time),
    bars: candles.length,
    atrM1: Math.round(atrP * 100) / 100,
    n: sum.n,
    days: sum.days,
    tpd: sum.tradesPerDay,
    wr: sum.winRate,
    ev: Math.round(sum.evPips * 100) / 100,
    net: Math.round(sum.netPips * 10) / 10,
    daily: sum.days > 0 ? Math.round((sum.netPips / sum.days) * 100) / 100 : 0,
    dailyMap,
    trades: sum.trades,
  }
}

function main() {
  const results = PAIR_IDS.map(runPair)
  const ok = results.filter((r) => r.ok) as Extract<
    (typeof results)[number],
    { ok: true }
  >[]
  if (ok.length < 4) {
    const miss = results.filter((r) => !r.ok)
    console.log(
      JSON.stringify(
        { status: 'waiting_data', ready: ok.map((r) => r.pairId), miss },
        null,
        2,
      ),
    )
    writeFileSync(
      'backtest/out/desk4_corr_book.json',
      JSON.stringify({ status: 'waiting_data', results }, null, 2),
    )
    return
  }

  const daySet = new Set<string>()
  for (const r of ok) for (const d of r.dailyMap.keys()) daySet.add(d)
  const days = [...daySet].sort()

  const series: Record<string, number[]> = {}
  for (const r of ok) {
    series[r.pairId] = days.map((d) => r.dailyMap.get(d) ?? 0)
  }

  const corr: Record<string, Record<string, number>> = {}
  for (const a of PAIR_IDS) {
    corr[a] = {}
    for (const b of PAIR_IDS) {
      corr[a]![b] =
        Math.round(pearson(series[a]!, series[b]!) * 1000) / 1000
    }
  }

  const bookDaily = days.map((_, i) =>
    PAIR_IDS.reduce((s, id) => s + (series[id]![i] ?? 0), 0),
  )
  const bookNet = bookDaily.reduce((s, v) => s + v, 0)
  const bookMean = bookDaily.length ? bookNet / bookDaily.length : 0
  const bookStd = stdev(bookDaily)
  const naiveSumDaily = ok.reduce((s, r) => s + r.daily, 0)
  const naiveSumNet = ok.reduce((s, r) => s + r.net, 0)

  // Variance of equal-weight book vs independent assumption
  const vars = PAIR_IDS.map((id) => stdev(series[id]!) ** 2)
  const indepVar = vars.reduce((s, v) => s + v, 0)
  const bookVar = bookStd ** 2
  const diversifyRatio = indepVar > 0 ? bookVar / indepVar : 1
  // Effective independent pair count ≈ n / (1+(n-1)ρ̄)
  const offDiag: number[] = []
  for (let i = 0; i < PAIR_IDS.length; i++) {
    for (let j = i + 1; j < PAIR_IDS.length; j++) {
      offDiag.push(corr[PAIR_IDS[i]!]![PAIR_IDS[j]!] ?? 0)
    }
  }
  const avgCorr =
    offDiag.length > 0
      ? offDiag.reduce((s, v) => s + v, 0) / offDiag.length
      : 0
  const n = PAIR_IDS.length
  const effN = n / (1 + (n - 1) * Math.max(0, avgCorr))

  const out = {
    window: '2026-08 → 2026-10',
    note: 'Peak Drive SL12/TP24/hold90 · one position per pair · daily PnL correlation on exit day (JST)',
    pairs: ok.map(({ dailyMap: _d, trades: _t, ...rest }) => rest),
    correlationDaily: corr,
    avgPairCorr: Math.round(avgCorr * 1000) / 1000,
    effectiveIndependentPairs: Math.round(effN * 100) / 100,
    varianceRatioVsIndependent: Math.round(diversifyRatio * 1000) / 1000,
    book: {
      days: days.length,
      netPips: Math.round(bookNet * 10) / 10,
      dailyMean: Math.round(bookMean * 100) / 100,
      dailyStd: Math.round(bookStd * 100) / 100,
      sharpeLike:
        bookStd > 0 ? Math.round((bookMean / bookStd) * 100) / 100 : 0,
      naiveSumNet: Math.round(naiveSumNet * 10) / 10,
      naiveSumDaily: Math.round(naiveSumDaily * 100) / 100,
      trades: ok.reduce((s, r) => s + r.n, 0),
    },
  }

  mkdirSync('backtest/out', { recursive: true })
  writeFileSync('backtest/out/desk4_corr_book.json', JSON.stringify(out, null, 2))
  console.log(JSON.stringify(out, null, 2))
}

main()
