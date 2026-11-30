/**
 * Verify Peak SL/TP per desk pair: fixed 12/24 vs grid vs ATR-scaled.
 * Uses longest available Dukascopy M1 (Aug–Oct when present, else Oct).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { atr } from '../src/lib/indicators.ts'
import type { Candle } from '../src/lib/marketData.ts'
import { getPair, type PairId } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { simulateHistTrades } from '../src/lib/histTrades.ts'
import { SIMPLE } from '../src/lib/simpleSignal.ts'
import { deskBoardSpreadPips } from '../src/lib/filters.ts'

const PAIR_IDS: PairId[] = [
  'USDJPY',
  'EURJPY',
  'EURUSD',
  'AUDJPY',
  'GBPJPY',
]

const S = SIMPLE as {
  slPips: number
  tpPips: number
  useFixedRisk: boolean
  slMin: number
  slMax: number
  tpMin: number
  tpMax: number
  slAtrMult: number
  tpRr: number
  maxHoldBars: number
  beTriggerPips: number
  beLockPips: number
  maxLossPips: number
  dailyLossCapPips: number
}

function loadCandles(paths: string[]): Candle[] {
  const by = new Map<number, Candle>()
  for (const p of paths) {
    if (!existsSync(p)) continue
    const j = JSON.parse(readFileSync(p, 'utf8'))
    const arr = Array.isArray(j) ? j : j.candles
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
  }
  return [...by.values()].sort((a, b) => a.time - b.time)
}

function pathsFor(pairId: PairId): { paths: string[]; label: string } {
  if (pairId === 'USDJPY') {
    const long = [
      'backtest/data/usdjpy_m1_dukascopy_2026aug.json',
      'backtest/data/usdjpy_m1_dukascopy_2026sep.json',
      'backtest/data/usdjpy_m1_dukascopy_2026oct.json',
    ]
    if (long.every((p) => existsSync(p))) {
      return { paths: long, label: 'duka_aug_sep_oct' }
    }
    return {
      paths: ['backtest/data/duka_multi/USDJPY_m1_2026oct.json'],
      label: 'duka_oct',
    }
  }
  const desk = ['2026aug', '2026sep', '2026oct'].map(
    (m) => `backtest/data/duka_desk4/${pairId}_m1_${m}.json`,
  )
  const haveDesk = desk.filter((p) => existsSync(p))
  const oct = `backtest/data/duka_multi/${pairId}_m1_2026oct.json`
  const paths = [...haveDesk]
  if (existsSync(oct) && !haveDesk.includes(oct)) paths.push(oct)
  const label =
    haveDesk.length >= 2
      ? `duka_desk4_${haveDesk.length}m+oct`
      : haveDesk.length === 1
        ? 'duka_partial+oct'
        : existsSync(oct)
          ? 'duka_oct'
          : 'missing'
  return { paths, label }
}

function jstStamp(t: number): string {
  return new Date(t * 1000).toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' })
}

function avgAtr(candles: Candle[], pip: number): number {
  const a = atr(candles, 14)
  if (!a.length) return 0
  return a.reduce((s, x) => s + x.value / pip, 0) / a.length
}

function applyFixed(sl: number, tp: number) {
  S.useFixedRisk = true
  S.slPips = sl
  S.tpPips = tp
  S.slMin = sl
  S.slMax = sl
  S.tpMin = tp
  S.tpMax = tp
  S.maxHoldBars = 90
  S.beTriggerPips = sl
  S.beLockPips = 2
  S.maxLossPips = sl
  S.dailyLossCapPips = sl
}

function applyAtrScale(refSl = 12, refAtr = 2) {
  S.useFixedRisk = false
  S.slAtrMult = refSl / refAtr
  S.tpRr = 2
  S.slMin = 8
  S.slMax = 20
  S.tpMin = 16
  S.tpMax = 40
  S.slPips = refSl
  S.tpPips = refSl * 2
  S.maxHoldBars = 90
  S.beTriggerPips = refSl
  S.beLockPips = 2
  S.maxLossPips = 20
  S.dailyLossCapPips = refSl
}

type Row = {
  mode: string
  sl: number
  tp: number
  n: number
  days: number
  tpd: number
  wr: number
  ev: number
  daily: number
  net: number
}

function run(
  candles: Candle[],
  pairId: PairId,
  mode: string,
  sl: number,
  tp: number,
): Row | null {
  const pair = getPair(pairId)
  if (candles.length < 400) return null
  const from = candles[Math.min(200, candles.length - 1)]!.time
  const sigs = listHistoricalSignals(candles, pair, from)
  const sum = simulateHistTrades(candles, sigs, pair)
  const daily = sum.days > 0 ? sum.netPips / sum.days : 0
  return {
    mode,
    sl,
    tp,
    n: sum.n,
    days: sum.days,
    tpd: sum.tradesPerDay,
    wr: sum.winRate,
    ev: sum.evPips,
    daily: Math.round(daily * 100) / 100,
    net: Math.round(sum.netPips * 10) / 10,
  }
}

function score(r: Row): number {
  // Prefer daily, then EV; require enough trades.
  if (r.n < 5) return -1e9
  return r.daily * 10 + r.ev
}

const SL_GRID = [8, 10, 12, 14, 16, 18, 20]
const RR_GRID = [1.5, 2, 2.5]

const out: Array<{
  pairId: PairId
  label: string
  source: string
  bars: number
  atrM1: number
  gmoSpread: number
  from: string | null
  to: string | null
  baseline1224: Row | null
  atrScaled: Row | null
  best: Row | null
  gridTop: Row[]
  verdict: string
}> = []

for (const pairId of PAIR_IDS) {
  const { paths, label } = pathsFor(pairId)
  const candles = loadCandles(paths)
  const pair = getPair(pairId)
  if (candles.length < 400) {
    out.push({
      pairId,
      label: pair.label,
      source: label,
      bars: candles.length,
      atrM1: 0,
      gmoSpread: deskBoardSpreadPips(pairId),
      from: null,
      to: null,
      baseline1224: null,
      atrScaled: null,
      best: null,
      gridTop: [],
      verdict: 'データ不足 · 12/24据え置き',
    })
    continue
  }

  const atrM1 = Math.round(avgAtr(candles, pair.pip) * 100) / 100
  applyFixed(12, 24)
  const baseline = run(candles, pairId, 'fixed_12_24', 12, 24)

  applyAtrScale(12, 2)
  const atrScaled = run(candles, pairId, 'atr_scale', 12, 24)

  const grid: Row[] = []
  for (const sl of SL_GRID) {
    for (const rr of RR_GRID) {
      const tp = Math.round(sl * rr)
      applyFixed(sl, tp)
      const r = run(candles, pairId, `fixed_${sl}_${tp}`, sl, tp)
      if (r) grid.push(r)
    }
  }
  grid.sort((a, b) => score(b) - score(a))
  const best = grid[0] ?? null

  let verdict = '12/24維持'
  if (best && baseline) {
    const lift = best.daily - baseline.daily
    const same =
      best.sl === 12 && best.tp === 24
    if (!same && lift >= 0.4 && best.n >= 8) {
      verdict = `変更推奨 → SL${best.sl}/TP${best.tp}（日次+${lift.toFixed(2)}p）`
    } else if (
      atrScaled &&
      atrScaled.daily - baseline.daily >= 0.4 &&
      atrScaled.n >= 8
    ) {
      verdict = `ATR連動が優位（日次 ${atrScaled.daily} vs ${baseline.daily}）`
    } else {
      verdict = `12/24維持（最良 ${best.sl}/${best.tp} 差${lift.toFixed(2)}p/日）`
    }
  }

  out.push({
    pairId,
    label: pair.label,
    source: label,
    bars: candles.length,
    atrM1,
    gmoSpread: deskBoardSpreadPips(pairId),
    from: jstStamp(candles[0]!.time),
    to: jstStamp(candles[candles.length - 1]!.time),
    baseline1224: baseline,
    atrScaled,
    best,
    gridTop: grid.slice(0, 5),
    verdict,
  })
  console.log(
    pairId,
    label,
    'bars',
    candles.length,
    'atr',
    atrM1,
    'base',
    baseline?.daily,
    'best',
    best?.sl,
    best?.tp,
    best?.daily,
    verdict,
  )
}

mkdirSync('backtest/out', { recursive: true })
const payload = {
  at: new Date().toISOString(),
  note: 'Peak entries locked · exit SL/TP grid · hold90 · BE=SL · hist spread 0.2p in sim',
  pairs: out,
}
writeFileSync(
  'backtest/out/desk_risk_verify.json',
  JSON.stringify(payload, null, 2),
)
console.log('wrote backtest/out/desk_risk_verify.json')
