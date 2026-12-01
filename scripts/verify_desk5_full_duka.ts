/**
 * Multi-year Dukascopy M1 verification (2022–2026) for desk-5.
 * Uses locked pair profiles; reports overall + per-year.
 *
 * Data: backtest/data/duka_desk5/{PAIR}_m1_{YYYY}{mon}.json
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs'
import type { Candle } from '../src/lib/marketData.ts'
import { getPair, type PairId } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { simulateHistTrades } from '../src/lib/histTrades.ts'
import { SIMPLE } from '../src/lib/simpleSignal.ts'
import { deskBoardSpreadPips } from '../src/lib/filters.ts'
import {
  DESK_PAIR_PROFILES,
  getDeskPairProfile,
} from '../src/lib/deskPairProfiles.ts'

const PAIR_IDS: PairId[] = [
  'USDJPY',
  'EURJPY',
  'EURUSD',
  'AUDJPY',
  'GBPJPY',
]
const YEARS = [2022, 2023, 2024, 2025, 2026]
const SIM_SPREAD = 0.2
const DIR = 'backtest/data/duka_desk5'

type Snap = Record<string, unknown>
function snap(): Snap {
  return { ...SIMPLE }
}
function restore(s: Snap) {
  Object.assign(SIMPLE, s)
}

function applyProfile(pairId: PairId) {
  const desk = getDeskPairProfile(pairId)
  const S = SIMPLE as typeof SIMPLE & Record<string, unknown>
  if (!desk) {
    S.useFixedRisk = false
    S.slPips = 12
    S.tpPips = 24
    S.slMin = 8
    S.slMax = 16
    S.tpMin = 16
    S.tpMax = 32
    S.maxHoldBars = 75
    S.beTriggerPips = 12
    S.beLockPips = 2
    S.entryCooldownBars = 20
    S.adxMin = 24
    S.adxPrime = 28
    S.minAtrPips = 1.6
    S.requireHtf = false
    return
  }
  S.useFixedRisk = true
  S.slPips = desk.slPips
  S.tpPips = desk.tpPips
  S.slMin = desk.slPips
  S.slMax = desk.slPips
  S.tpMin = desk.tpPips
  S.tpMax = desk.tpPips
  S.maxHoldBars = desk.maxHoldBars
  S.dayMaxHoldBars = desk.maxHoldBars
  S.beTriggerPips = desk.beTriggerPips
  S.beLockPips = desk.beLockPips
  S.maxLossPips = desk.slPips
  S.dailyLossCapPips = desk.slPips
  S.entryCooldownBars = desk.entryCooldownBars
  S.adxMin = desk.adxMin
  S.adxPrime = desk.adxPrime
  S.minAtrPips = desk.minAtrPips
  S.requireHtf = desk.requireHtf
  S.requireWt = desk.requireWt
  S.requireDi = desk.requireDi
  S.requireRsi = desk.requireRsi
}

function loadYear(pairId: PairId, year: number): Candle[] {
  const by = new Map<number, Candle>()
  const files: string[] = []
  if (existsSync(DIR)) {
    for (const name of readdirSync(DIR)) {
      if (
        name.startsWith(`${pairId}_m1_${year}`) &&
        name.endsWith('.json')
      ) {
        files.push(`${DIR}/${name}`)
      }
    }
  }
  if (pairId === 'USDJPY' && year === 2026) {
    for (const mon of [
      'jan',
      'feb',
      'mar',
      'apr',
      'may',
      'jun',
      'jul',
      'aug',
      'sep',
      'oct',
      'nov',
      'dec',
    ]) {
      const p = `backtest/data/usdjpy_m1_dukascopy_2026${mon}.json`
      if (existsSync(p)) files.push(p)
    }
  }
  const desk4 = 'backtest/data/duka_desk4'
  if (existsSync(desk4) && year === 2026) {
    for (const name of readdirSync(desk4)) {
      if (name.startsWith(`${pairId}_m1_2026`) && name.endsWith('.json')) {
        files.push(`${desk4}/${name}`)
      }
    }
  }
  for (const path of [...new Set(files)]) {
    const j = JSON.parse(readFileSync(path, 'utf8'))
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

function jstStamp(t: number): string {
  return new Date(t * 1000).toLocaleString('sv-SE', { timeZone: 'Asia/Tokyo' })
}

function runYear(pairId: PairId, year: number) {
  const candles = loadYear(pairId, year)
  if (candles.length < 400) {
    return {
      year,
      bars: candles.length,
      skipped: true as const,
      reason: 'insufficient',
    }
  }
  const pair = getPair(pairId)
  const gmo = deskBoardSpreadPips(pairId)
  const extra = Math.max(0, gmo - SIM_SPREAD)
  applyProfile(pairId)
  const from = candles[Math.min(200, candles.length - 1)]!.time
  const sigs = listHistoricalSignals(candles, pair, from)
  const sum = simulateHistTrades(candles, sigs, pair)
  const netGmo = sum.netPips - extra * sum.n
  const evGmo = sum.n > 0 ? netGmo / sum.n : 0
  const dailyGmo = sum.days > 0 ? netGmo / sum.days : 0
  return {
    year,
    bars: candles.length,
    skipped: false as const,
    from: jstStamp(candles[0]!.time),
    to: jstStamp(candles[candles.length - 1]!.time),
    n: sum.n,
    days: sum.days,
    tpd: sum.tradesPerDay,
    wr: sum.winRate,
    evGmo: Math.round(evGmo * 100) / 100,
    dailyGmo: Math.round(dailyGmo * 100) / 100,
    netGmo: Math.round(netGmo * 10) / 10,
  }
}

const baseline = snap()
const pairsOut = []

for (const pairId of PAIR_IDS) {
  const desk = getDeskPairProfile(pairId)
  const byYear = []
  console.log(`\n=== ${pairId} ===`)
  for (const year of YEARS) {
    const y = runYear(pairId, year)
    restore(baseline)
    byYear.push(y)
    if (y.skipped) {
      console.log(`  ${year}: skip bars=${y.bars}`)
    } else {
      console.log(
        `  ${year}: n=${y.n} wr=${y.wr}% daily=${y.dailyGmo} net=${y.netGmo} bars=${y.bars}`,
      )
    }
  }
  const active = byYear.filter((y) => !y.skipped) as Array<{
    year: number
    n: number
    days: number
    wr: number
    evGmo: number
    dailyGmo: number
    netGmo: number
    bars: number
  }>
  const n = active.reduce((s, y) => s + y.n, 0)
  const days = active.reduce((s, y) => s + y.days, 0)
  const netGmo = active.reduce((s, y) => s + y.netGmo, 0)
  const winsApprox = active.reduce(
    (s, y) => s + (y.wr / 100) * y.n,
    0,
  )
  pairsOut.push({
    pairId,
    label: getPair(pairId).label,
    profile: desk
      ? `SL${desk.slPips}/TP${desk.tpPips}`
      : 'USDJPY Peak Heavy50',
    gmoSpread: deskBoardSpreadPips(pairId),
    years: byYear,
    total: {
      yearsCovered: active.map((y) => y.year),
      bars: active.reduce((s, y) => s + y.bars, 0),
      n,
      days,
      wr: n > 0 ? Math.round((1000 * winsApprox) / n) / 10 : 0,
      evGmo: n > 0 ? Math.round((netGmo / n) * 100) / 100 : 0,
      dailyGmo: days > 0 ? Math.round((netGmo / days) * 100) / 100 : 0,
      netGmo: Math.round(netGmo * 10) / 10,
    },
  })
}

const naiveSumDaily = pairsOut.reduce(
  (s, p) => s + (p.total.dailyGmo || 0),
  0,
)

const out = {
  at: new Date().toISOString(),
  source: 'duka_desk5 M1 (HistData ASCII bulk + Dukascopy bi5 where present)',
  range: '2022–2026 (per available months)',
  note: 'USDJPY Peak lock · other pairs deskPairProfiles · GMO principal vs sim0.2 · year slices then sum · HistData used to fill years while Dukascopy hourly feed throttled',
  profiles: Object.fromEntries(
    Object.entries(DESK_PAIR_PROFILES).map(([k, v]) => [
      k,
      {
        sl: v!.slPips,
        tp: v!.tpPips,
        hold: v!.maxHoldBars,
        adx: v!.adxMin,
        atr: v!.minAtrPips,
        htf: v!.requireHtf,
      },
    ]),
  ),
  pairs: pairsOut,
  naiveSumDailyGmo: Math.round(naiveSumDaily * 100) / 100,
}

mkdirSync('backtest/out', { recursive: true })
writeFileSync(
  'backtest/out/desk5_full_duka_verify.json',
  JSON.stringify(out, null, 2),
)
console.log('\nnaiveSumDailyGmo', out.naiveSumDailyGmo)
console.log('wrote backtest/out/desk5_full_duka_verify.json')
