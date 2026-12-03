/**
 * Diagnose current desk-5 locks: breakdown by year × side × session × exit reason.
 * Run: npx --yes tsx scripts/diag_desk5_breakdown.ts
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs'
import type { Candle } from '../src/lib/marketData.ts'
import { getPair, type PairId } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { simulateHistTrades } from '../src/lib/histTrades.ts'
import { SIMPLE } from '../src/lib/simpleSignal.ts'
import { deskBoardSpreadPips } from '../src/lib/filters.ts'
import { detectFxSession } from '../src/lib/apex.ts'
import { getDeskPairProfile } from '../src/lib/deskPairProfiles.ts'

const PAIRS: PairId[] = ['USDJPY', 'EURJPY', 'EURUSD', 'AUDJPY', 'GBPJPY']
const YEARS = [2022, 2023, 2024, 2025, 2026]
const SIM_SPREAD = 0.2
const DIR = 'backtest/data/duka_desk5'

type Snap = Record<string, unknown>
const snap = (): Snap => ({ ...SIMPLE })
const restore = (s: Snap) => Object.assign(SIMPLE, s)

function applyProfile(pairId: PairId) {
  const desk = getDeskPairProfile(pairId)
  const S = SIMPLE as typeof SIMPLE & Record<string, unknown>
  if (!desk) {
    S.useFixedRisk = false
    S.slPips = 12; S.tpPips = 24; S.slMin = 8; S.slMax = 16
    S.tpMin = 16; S.tpMax = 32; S.maxHoldBars = 75; S.dayMaxHoldBars = 75
    S.beTriggerPips = 12; S.beLockPips = 2; S.entryCooldownBars = 20
    S.adxMin = 24; S.adxPrime = 28; S.minAtrPips = 1.6
    S.requireHtf = false; S.requireWt = true; S.requireDi = true; S.requireRsi = true
    return
  }
  S.useFixedRisk = true
  S.slPips = desk.slPips; S.tpPips = desk.tpPips
  S.slMin = desk.slPips; S.slMax = desk.slPips
  S.tpMin = desk.tpPips; S.tpMax = desk.tpPips
  S.maxHoldBars = desk.maxHoldBars; S.dayMaxHoldBars = desk.maxHoldBars
  S.beTriggerPips = desk.beTriggerPips; S.beLockPips = desk.beLockPips
  S.maxLossPips = desk.slPips; S.dailyLossCapPips = desk.slPips
  S.entryCooldownBars = desk.entryCooldownBars
  S.adxMin = desk.adxMin; S.adxPrime = desk.adxPrime
  S.minAtrPips = desk.minAtrPips
  S.requireHtf = desk.requireHtf; S.requireWt = desk.requireWt
  S.requireDi = desk.requireDi; S.requireRsi = desk.requireRsi
}

function loadYear(pairId: PairId, year: number): Candle[] {
  const by = new Map<number, Candle>()
  if (existsSync(DIR)) {
    for (const name of readdirSync(DIR)) {
      if (name.startsWith(`${pairId}_m1_${year}`) && name.endsWith('.json')) {
        const j = JSON.parse(readFileSync(`${DIR}/${name}`, 'utf8'))
        const arr = Array.isArray(j) ? j : j.candles
        for (const c of arr) {
          by.set(c.time, { time: c.time, open: +c.open, high: +c.high, low: +c.low, close: +c.close, volume: +(c.volume ?? 0) })
        }
      }
    }
  }
  return [...by.values()].sort((a, b) => a.time - b.time)
}

const baseline = snap()
const out: Record<string, unknown> = { at: new Date().toISOString(), pairs: {} }

for (const pairId of PAIRS) {
  const pair = getPair(pairId)
  const extra = Math.max(0, deskBoardSpreadPips(pairId) - SIM_SPREAD)
  const years: Record<string, unknown> = {}
  console.log(`\n=== ${pairId} ===`)
  for (const year of YEARS) {
    const candles = loadYear(pairId, year)
    if (candles.length < 400) { years[year] = { skipped: true }; continue }
    applyProfile(pairId)
    const from = candles[Math.min(200, candles.length - 1)]!.time
    const sigs = listHistoricalSignals(candles, pair, from)
    const sum = simulateHistTrades(candles, sigs, pair)
    restore(baseline)
    const netGmo = sum.netPips - extra * sum.n
    const bySide: Record<string, { n: number; net: number }> = {}
    const byReason: Record<string, { n: number; net: number }> = {}
    const bySession: Record<string, { n: number; net: number }> = {}
    const byGrade: Record<string, { n: number; net: number }> = {}
    for (const t of sum.trades) {
      const p = t.pnlPips - extra
      const add = (rec: Record<string, { n: number; net: number }>, k: string) => {
        rec[k] = rec[k] ?? { n: 0, net: 0 }
        rec[k]!.n += 1
        rec[k]!.net = Math.round((rec[k]!.net + p) * 10) / 10
      }
      add(bySide, t.side)
      add(byReason, t.reason)
      add(bySession, detectFxSession(t.entryTime) ?? 'off')
      add(byGrade, t.grade ?? '?')
    }
    years[year] = {
      n: sum.n, wr: sum.winRate, netGmo: Math.round(netGmo * 10) / 10,
      bySide, byReason, bySession, byGrade,
    }
    console.log(`  ${year}: n=${sum.n} netGmo=${Math.round(netGmo * 10) / 10} side=${JSON.stringify(bySide)} sess=${JSON.stringify(bySession)} reason=${JSON.stringify(byReason)}`)
  }
  ;(out.pairs as Record<string, unknown>)[pairId] = years
}

mkdirSync('backtest/out', { recursive: true })
writeFileSync('backtest/out/desk5_diag.json', JSON.stringify(out, null, 2))
console.log('\nwrote backtest/out/desk5_diag.json')
