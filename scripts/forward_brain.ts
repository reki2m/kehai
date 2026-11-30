/**
 * Walk-forward: static Peak vs self-learning brain (month folds).
 * Train on closed trades through month t, trade month t+1 with learned policy.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { getPair } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { simulateHistTrades } from '../src/lib/histTrades.ts'
import { SIMPLE } from '../src/lib/simpleSignal.ts'
import { atr } from '../src/lib/indicators.ts'
import {
  defaultBrain,
  learn,
  type BrainState,
  type PeakPolicy,
} from '../src/lib/traderBrain.ts'
import type { Candle } from '../src/lib/marketData.ts'
import type { ClosedTrade, SessionStatsState } from '../src/lib/sessionStats.ts'
import type { HistTrade } from '../src/lib/histTrades.ts'
import type { FxSession } from '../src/lib/apex.ts'
import { detectFxSession } from '../src/lib/apex.ts'

function loadMonth(name: string): Candle[] {
  const f = `backtest/data/usdjpy_m1_dukascopy_2026${name}.json`
  if (!existsSync(f)) return []
  return JSON.parse(readFileSync(f, 'utf8'))
    .map((c: any) => ({
      time: c.time,
      open: +c.open,
      high: +c.high,
      low: +c.low,
      close: +c.close,
      volume: 0,
    }))
    .sort((a: Candle, b: Candle) => a.time - b.time)
}

function applyPolicy(p: PeakPolicy) {
  const S = SIMPLE as any
  S.adxMin = p.adxMin
  S.adxPrime = p.adxPrime
  S.minAtrPips = p.minAtrPips
  S.entryCooldownBars = p.entryCooldownBars
  S.maxHoldBars = p.maxHoldBars
  S.dayMaxHoldBars = p.maxHoldBars
  S.beTriggerPips = p.beTriggerPips
  S.beLockPips = p.beLockPips
  S.slPips = p.slPips
  S.tpPips = p.tpPips
  S.slMin = p.slPips
  S.slMax = p.slPips
  S.tpMin = p.tpPips
  S.tpMax = p.tpPips
  S.requireRsi = p.requireRsi
  S.requireWt = p.requireWt
  S.requireDi = p.requireDi
  S.useFixedRisk = true
}

function resetBase() {
  applyPolicy({
    ...defaultBrain().policy,
    adxMin: 24,
    adxPrime: 28,
    minAtrPips: 1.2,
    entryCooldownBars: 5,
    maxHoldBars: 75,
    beTriggerPips: 12,
    beLockPips: 2,
    dailyLossCapPips: 36,
    slPips: 12,
    tpPips: 24,
    requireRsi: true,
    requireWt: true,
    requireDi: true,
    paused: false,
    pauseReason: null,
    autoDisabledSessions: [],
    mode: 'normal',
    lesson: '',
    updatedAt: 0,
    tradesLearned: 0,
    rollingNet: 0,
    rollingWr: 0,
    version: 1,
  })
}

function tradesToClosed(trades: HistTrade[], pairId: string): ClosedTrade[] {
  return trades.map((t, i) => {
    const session = (detectFxSession(t.entryTime) ?? 'london') as FxSession
    return {
      id: `${t.entryTime}-${i}`,
      openedAt: t.entryTime * 1000,
      closedAt: t.exitTime * 1000,
      session,
      side: t.side,
      expectedEntry: t.entry,
      slipPips: 0.2,
      pnlPips: t.pnlPips,
      exit: t.reason === 'TP' ? 'TP' : t.reason === 'SL' || t.reason === 'BE_SL' ? 'SL' : 'OTHER',
      pairId,
    }
  })
}

function monthAtr(candles: Candle[]): number {
  const a = atr(candles, 14)
  if (!a.length) return 0
  const pip = 0.01
  return a.reduce((s, x) => s + x.value / pip, 0) / a.length
}

function runFold(candles: Candle[], pairId: string) {
  if (candles.length < 200) return null
  const pair = getPair('USDJPY')
  const from = candles[120]!.time
  const sigs = listHistoricalSignals(candles, pair, from)
  // Drop auto-disabled sessions if any baked into SIMPLE via side channel — filter here
  const sum = simulateHistTrades(candles, sigs, pair)
  const daily = sum.days > 0 ? sum.netPips / sum.days : 0
  return {
    n: sum.n,
    wr: sum.winRate,
    ev: sum.evPips,
    net: sum.netPips,
    daily: Math.round(daily * 100) / 100,
    days: sum.days,
    trades: sum.trades,
    atr: Math.round(monthAtr(candles) * 100) / 100,
  }
}

const months = [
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
]
const pairId = 'USDJPY'

// Static Peak (locked exit boost)
resetBase()
const staticRows = []
for (const m of months) {
  const c = loadMonth(m)
  const r = runFold(c, pairId)
  if (!r) continue
  staticRows.push({ month: m, ...r, trades: undefined })
  console.log('STATIC', m, 'daily', r.daily, 'n', r.n, 'wr', r.wr, 'net', r.net)
}

// Walk-forward brain
let brain: BrainState = defaultBrain()
let closedAll: ClosedTrade[] = []
const brainRows = []
for (const m of months) {
  const c = loadMonth(m)
  if (!c.length) continue

  // Trade this month with current policy (pause → skip)
  if (brain.policy.paused) {
    // Soft reset pause at month boundary for WF (otherwise stuck forever)
    brain = {
      ...brain,
      policy: {
        ...brain.policy,
        paused: false,
        pauseReason: null,
        mode: 'defend',
        lesson: '月次WF: 休場解除して守勢再開',
      },
    }
  }
  applyPolicy(brain.policy)
  const r = runFold(c, pairId)
  if (!r) continue

  // Filter sessions auto-disabled
  let net = r.net
  let n = r.n
  let trades = r.trades
  if (brain.policy.autoDisabledSessions.length) {
    const allow = new Set(
      (['tokyo', 'london', 'ny'] as FxSession[]).filter(
        (s) => !brain.policy.autoDisabledSessions.includes(s),
      ),
    )
    trades = r.trades.filter((t) => {
      const s = detectFxSession(t.entryTime)
      return s && allow.has(s)
    })
    // Re-sim roughly: keep filtered trade pnls only (occupancy not re-walked)
    net = Math.round(trades.reduce((s, t) => s + t.pnlPips, 0) * 10) / 10
    n = trades.length
  }
  const days = Math.max(1, r.days)
  const daily = Math.round((net / days) * 100) / 100
  const wr = n
    ? Math.round((trades.filter((t) => t.pnlPips > 0).length / n) * 1000) / 10
    : 0
  brainRows.push({
    month: m,
    daily,
    n,
    wr,
    net,
    days,
    atr: r.atr,
    mode: brain.policy.mode,
    lesson: brain.policy.lesson,
    cool: brain.policy.entryCooldownBars,
    paused: brain.policy.paused,
  })
  console.log(
    'BRAIN ',
    m,
    'daily',
    daily,
    'n',
    n,
    'wr',
    wr,
    'mode',
    brain.policy.mode,
  )

  // Learn after month (asOf = last close so day1/day3 windows are causal)
  const monthClosed = tradesToClosed(trades, pairId)
  closedAll = [...closedAll, ...monthClosed].slice(-500)
  const stats: SessionStatsState = {
    open: null,
    closed: closedAll,
    disabledSessions: [],
  }
  const asOfMs = closedAll[closedAll.length - 1]?.closedAt ?? Date.now()
  brain = learn(
    { stats, atrPips: r.atr, histDailyPips: daily, asOfMs },
    brain,
  )
}

const staticNet = staticRows.reduce((s, r) => s + (r.net as number), 0)
const brainNet = brainRows.reduce((s, r) => s + r.net, 0)
const staticDaily =
  staticRows.reduce((s, r) => s + (r.daily as number) * (r.days as number), 0) /
  Math.max(
    1,
    staticRows.reduce((s, r) => s + (r.days as number), 0),
  )
const brainDaily =
  brainRows.reduce((s, r) => s + r.daily * (r.days ?? 1), 0) /
  Math.max(
    1,
    brainRows.reduce((s, r) => s + ((r as any).days ?? 1), 0),
  )

// Fix brain daily aggregate using month nets / total days from static days map
const daysMap = new Map(staticRows.map((r) => [r.month, r.days as number]))
const brainDays = brainRows.reduce((s, r) => s + (daysMap.get(r.month) ?? 1), 0)
const brainDaily2 = brainDays ? brainNet / brainDays : 0
const staticDays = staticRows.reduce((s, r) => s + (r.days as number), 0)
const staticDaily2 = staticDays ? staticNet / staticDays : 0

mkdirSync('backtest/out', { recursive: true })
const out = {
  static: { net: Math.round(staticNet * 10) / 10, daily: Math.round(staticDaily2 * 100) / 100, rows: staticRows },
  brain: {
    net: Math.round(brainNet * 10) / 10,
    daily: Math.round(brainDaily2 * 100) / 100,
    rows: brainRows,
  },
  note:
    'Brain = risk governor (pause / daily cap / BE). Peak entry filters locked. Session auto-prune disabled after WF.',
  verdict:
    brainNet > staticNet
      ? 'BRAIN_AHEAD'
      : brainNet > staticNet * 0.95
        ? 'BRAIN_NEAR'
        : 'STATIC_AHEAD',
}
writeFileSync('backtest/out/forward_brain.json', JSON.stringify(out, null, 2))
console.log('\nVERDICT', out.verdict)
console.log('STATIC net', out.static.net, 'daily', out.static.daily)
console.log('BRAIN  net', out.brain.net, 'daily', out.brain.daily)
void staticDaily
void brainDaily
