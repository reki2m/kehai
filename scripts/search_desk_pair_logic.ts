/**
 * Fast per-pair Peak search (non-USDJPY).
 * Gates regenerate hist signals; exits reuse the same signal list.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import type { Candle } from '../src/lib/marketData.ts'
import { getPair, type PairId } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { simulateHistTrades } from '../src/lib/histTrades.ts'
import { SIMPLE } from '../src/lib/simpleSignal.ts'
import { deskBoardSpreadPips } from '../src/lib/filters.ts'

const TARGETS: PairId[] = ['EURJPY', 'EURUSD', 'AUDJPY', 'GBPJPY']
const SIM_SPREAD = 0.2

function snap() {
  return { ...SIMPLE }
}
function restore(s: ReturnType<typeof snap>) {
  Object.assign(SIMPLE, s)
}

function setGates(p: {
  cool: number
  adx: number
  minAtr: number
  htf: boolean
}) {
  const S = SIMPLE as typeof SIMPLE & Record<string, unknown>
  S.entryCooldownBars = p.cool
  S.adxMin = p.adx
  S.adxPrime = Math.max(p.adx + 4, 28)
  S.minAtrPips = p.minAtr
  S.requireHtf = p.htf
  S.requireWt = true
  S.requireDi = true
  S.requireRsi = true
}

function setExit(p: { sl: number; tp: number; hold: number }) {
  const S = SIMPLE as typeof SIMPLE & Record<string, unknown>
  S.useFixedRisk = true
  S.slPips = p.sl
  S.tpPips = p.tp
  S.slMin = p.sl
  S.slMax = p.sl
  S.tpMin = p.tp
  S.tpMax = p.tp
  S.maxHoldBars = p.hold
  S.dayMaxHoldBars = p.hold
  S.beTriggerPips = p.sl
  S.beLockPips = 2
  S.maxLossPips = p.sl
  S.dailyLossCapPips = p.sl
}

function loadCandles(paths: string[]): Candle[] {
  const by = new Map<number, Candle>()
  for (const path of paths) {
    if (!existsSync(path)) continue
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

function pathsFor(pairId: PairId): string[] {
  const desk = ['2026aug', '2026sep', '2026oct'].map(
    (m) => `backtest/data/duka_desk4/${pairId}_m1_${m}.json`,
  )
  const have = desk.filter((p) => existsSync(p))
  const oct = `backtest/data/duka_multi/${pairId}_m1_2026oct.json`
  const paths = [...have]
  if (existsSync(oct) && !have.includes(oct)) paths.push(oct)
  return paths
}

type Trial = {
  id: string
  sl: number
  tp: number
  hold: number
  cool: number
  adx: number
  minAtr: number
  htf: boolean
  n: number
  days: number
  wr: number
  evGmo: number
  dailyGmo: number
  netGmo: number
  tpd: number
}

function score(t: Trial): number {
  if (t.n < 6) return -1e9 + t.n
  const sample = Math.min(1, t.n / 18)
  return (
    t.dailyGmo * 12 +
    t.evGmo * 3 +
    sample * 4 +
    (t.wr >= 48 ? 3 : t.wr >= 42 ? 1 : -2)
  )
}

const baseline = snap()
const report: Record<string, unknown> = {
  at: new Date().toISOString(),
  note: 'USDJPY locked · gate×exit search (signals cached per gate) · GMO vs 0.2',
  pairs: {} as Record<string, unknown>,
}

for (const pairId of TARGETS) {
  const t0 = Date.now()
  const candles = loadCandles(pathsFor(pairId))
  const pair = getPair(pairId)
  const gmo = deskBoardSpreadPips(pairId)
  const extra = Math.max(0, gmo - SIM_SPREAD)
  console.log('\n===', pairId, 'bars', candles.length, 'gmo', gmo)
  if (candles.length < 400) {
    ;(report.pairs as Record<string, unknown>)[pairId] = {
      error: 'insufficient',
      bars: candles.length,
    }
    continue
  }
  const from = candles[Math.min(200, candles.length - 1)]!.time

  const cools = [15, 20, 30]
  const adxs = pairId === 'EURUSD' ? [24, 28, 32, 36] : [22, 24, 28]
  const minAtrs =
    pairId === 'EURUSD'
      ? [0.9, 1.1, 1.4]
      : pairId === 'GBPJPY'
        ? [1.6, 2.0, 2.4]
        : [1.2, 1.6, 2.0]
  const htfs = pairId === 'EURUSD' ? [false, true] : [false]
  const sls = [8, 10, 12, 14, 16]
  const rrs = [1.5, 2, 2.5]
  const holds = [60, 90]

  const trials: Trial[] = []

  for (const cool of cools) {
    for (const adx of adxs) {
      for (const minAtr of minAtrs) {
        for (const htf of htfs) {
          setGates({ cool, adx, minAtr, htf })
          // exits unused for signal gen
          setExit({ sl: 12, tp: 24, hold: 90 })
          const sigs = listHistoricalSignals(candles, pair, from)
          for (const sl of sls) {
            for (const rr of rrs) {
              const tp = Math.round(sl * rr)
              for (const hold of holds) {
                setExit({ sl, tp, hold })
                const sum = simulateHistTrades(candles, sigs, pair)
                const netGmo = sum.netPips - extra * sum.n
                const evGmo = sum.n > 0 ? netGmo / sum.n : 0
                const dailyGmo = sum.days > 0 ? netGmo / sum.days : 0
                trials.push({
                  id: `sl${sl}_tp${tp}_h${hold}_c${cool}_adx${adx}_atr${minAtr}_htf${htf ? 1 : 0}`,
                  sl,
                  tp,
                  hold,
                  cool,
                  adx,
                  minAtr,
                  htf,
                  n: sum.n,
                  days: sum.days,
                  wr: sum.winRate,
                  evGmo: Math.round(evGmo * 100) / 100,
                  dailyGmo: Math.round(dailyGmo * 100) / 100,
                  netGmo: Math.round(netGmo * 10) / 10,
                  tpd: sum.tradesPerDay,
                })
              }
            }
          }
        }
      }
    }
  }

  restore(baseline)
  trials.sort((a, b) => score(b) - score(a))
  const positive = trials.filter(
    (t) => t.dailyGmo > 0.2 && t.evGmo > 0 && t.n >= 8,
  )
  const pick = positive[0] ?? trials[0]!

  // baseline 12/24 Peak gates
  setGates({ cool: 20, adx: 24, minAtr: 1.6, htf: false })
  setExit({ sl: 12, tp: 24, hold: 90 })
  const bSigs = listHistoricalSignals(candles, pair, from)
  const bSum = simulateHistTrades(candles, bSigs, pair)
  const bNet = bSum.netPips - extra * bSum.n
  const bDaily = bSum.days > 0 ? bNet / bSum.days : 0
  restore(baseline)

  const tradeable = pick.dailyGmo > 0.15 && pick.evGmo > 0 && pick.n >= 6
  ;(report.pairs as Record<string, unknown>)[pairId] = {
    label: pair.label,
    bars: candles.length,
    gmoSpread: gmo,
    ms: Date.now() - t0,
    baseline1224: {
      n: bSum.n,
      wr: bSum.winRate,
      dailyGmo: Math.round(bDaily * 100) / 100,
      netGmo: Math.round(bNet * 10) / 10,
    },
    chosen: pick,
    tradeable,
    softAvoid: !tradeable,
    positiveCount: positive.length,
    top: trials.slice(0, 10),
  }
  console.log(
    pairId,
    '→',
    pick.id,
    'daily',
    pick.dailyGmo,
    'ev',
    pick.evGmo,
    'n',
    pick.n,
    'wr',
    pick.wr,
    'tradeable',
    tradeable,
    `${((Date.now() - t0) / 1000).toFixed(1)}s`,
  )
}

restore(baseline)
mkdirSync('backtest/out', { recursive: true })
writeFileSync(
  'backtest/out/desk_pair_logic_search.json',
  JSON.stringify(report, null, 2),
)
console.log('\nwrote backtest/out/desk_pair_logic_search.json')
