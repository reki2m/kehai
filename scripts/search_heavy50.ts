/**
 * Slim hunt: low-frequency Peak for 50-lot desk (tpd≤1, EV/daily strong).
 */
import { readFileSync, existsSync } from 'fs'
import { getPair } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { simulateHistTrades } from '../src/lib/histTrades.ts'
import { SIMPLE } from '../src/lib/simpleSignal.ts'
import type { Candle } from '../src/lib/marketData.ts'

function load(files: string[]) {
  const by = new Map<number, Candle>()
  for (const f of files) {
    if (!existsSync(f)) continue
    for (const c of JSON.parse(readFileSync(f, 'utf8')) as Candle[]) {
      by.set(c.time, {
        time: c.time,
        open: +c.open,
        high: +c.high,
        low: +c.low,
        close: +c.close,
        volume: 0,
      })
    }
  }
  return [...by.values()].sort((a, b) => a.time - b.time)
}

const candles = load([
  'backtest/data/usdjpy_m1_dukascopy_2026aug.json',
  'backtest/data/usdjpy_m1_dukascopy_2026sep.json',
  'backtest/data/usdjpy_m1_dukascopy_2026oct.json',
])
const pair = getPair('USDJPY')
const from = candles[200]!.time
const S = SIMPLE as Record<string, number | boolean>

type Cfg = {
  label: string
  adxMin: number
  cool: number
  htf: boolean
  sl: number
  tp: number
  hold: number
  minAtr: number
}

function apply(cfg: Cfg) {
  S.adxMin = cfg.adxMin
  S.adxPrime = cfg.adxMin + 4
  S.entryCooldownBars = cfg.cool
  S.requireHtf = cfg.htf
  S.requireWt = true
  S.requireDi = true
  S.requireRsi = true
  S.slPips = cfg.sl
  S.tpPips = cfg.tp
  S.useFixedRisk = true
  S.slMin = cfg.sl
  S.slMax = cfg.sl
  S.tpMin = cfg.tp
  S.tpMax = cfg.tp
  S.maxHoldBars = cfg.hold
  S.beTriggerPips = Math.max(cfg.sl, 12)
  S.beLockPips = 2
  S.minAtrPips = cfg.minAtr
}

function run(cfg: Cfg) {
  apply(cfg)
  const sum = simulateHistTrades(
    candles,
    listHistoricalSignals(candles, pair, from),
    pair,
  )
  const daily = sum.days > 0 ? sum.netPips / sum.days : 0
  return {
    ...cfg,
    tpd: sum.tradesPerDay,
    ev: sum.evPips,
    daily: Math.round(daily * 100) / 100,
    wr: sum.winRate,
    n: sum.n,
    net: Math.round(sum.netPips * 10) / 10,
    days: sum.days,
  }
}

const peak = run({
  label: 'PEAK',
  adxMin: 24,
  cool: 5,
  htf: false,
  sl: 12,
  tp: 24,
  hold: 75,
  minAtr: 1.2,
})
console.log('PEAK', peak)

const grid: Cfg[] = []
for (const htf of [true, false]) {
  for (const adxMin of [28, 30, 32]) {
    for (const cool of [12, 20, 30]) {
      for (const [sl, tp] of [
        [12, 24],
        [12, 30],
        [15, 30],
      ] as const) {
        for (const hold of [75, 90]) {
          for (const minAtr of [1.6, 2.0]) {
            grid.push({
              label: `h${htf ? 1 : 0}_a${adxMin}_c${cool}_${sl}/${tp}_h${hold}_m${minAtr}`,
              adxMin,
              cool,
              htf,
              sl,
              tp,
              hold,
              minAtr,
            })
          }
        }
      }
    }
  }
}

console.log('grid', grid.length)
const rows = grid.map(run).filter((r) => r.n >= 10 && r.tpd <= 1.0 && r.daily >= 4)
rows.sort((a, b) => b.daily - a.daily || b.ev - a.ev)
console.log('kept', rows.length)
console.log(JSON.stringify(rows.slice(0, 12), null, 2))
