/**
 * KEHAI Trader Brain — self-learning Peak Drive policy.
 *
 * Learns from closed trades + live regime (ATR / streak).
 * Goal: maximize survival and edge (not a guarantee of "always win").
 */

import type { FxSession } from './apex'
import { SESSION_PROFILES } from './apex'
import { SIMPLE } from './simpleSignal'
import type { ClosedTrade, SessionStatsState } from './sessionStats'
import { summarizeBySession } from './sessionStats'

const STORAGE_KEY = 'kehai-trader-brain-v1'

export type TraderMode = 'attack' | 'normal' | 'defend' | 'pause'

export interface PeakPolicy {
  adxMin: number
  adxPrime: number
  minAtrPips: number
  entryCooldownBars: number
  maxHoldBars: number
  beTriggerPips: number
  beLockPips: number
  dailyLossCapPips: number
  slPips: number
  tpPips: number
  requireRsi: boolean
  requireWt: boolean
  requireDi: boolean
  paused: boolean
  pauseReason: string | null
  /** Auto-disabled sessions from learning (merged with manual). */
  autoDisabledSessions: FxSession[]
  mode: TraderMode
  lesson: string
  updatedAt: number
  tradesLearned: number
  rollingNet: number
  rollingWr: number
  version: number
}

export interface BrainState {
  policy: PeakPolicy
  history: Array<{
    at: number
    mode: TraderMode
    lesson: string
    rollingNet: number
  }>
}

function basePolicy(): PeakPolicy {
  return {
    adxMin: SIMPLE.adxMin,
    adxPrime: SIMPLE.adxPrime,
    minAtrPips: SIMPLE.minAtrPips,
    entryCooldownBars: SIMPLE.entryCooldownBars,
    maxHoldBars: SIMPLE.maxHoldBars,
    beTriggerPips: SIMPLE.beTriggerPips,
    beLockPips: SIMPLE.beLockPips,
    dailyLossCapPips: SIMPLE.dailyLossCapPips,
    slPips: SIMPLE.slPips,
    tpPips: SIMPLE.tpPips,
    requireRsi: SIMPLE.requireRsi,
    requireWt: SIMPLE.requireWt,
    requireDi: SIMPLE.requireDi,
    paused: false,
    pauseReason: null,
    autoDisabledSessions: [],
    mode: 'normal',
    lesson: 'Peak Drive 基準で待機学習中',
    updatedAt: Date.now(),
    tradesLearned: 0,
    rollingNet: 0,
    rollingWr: 0,
    version: 1,
  }
}

export function defaultBrain(): BrainState {
  return { policy: basePolicy(), history: [] }
}

export function loadBrain(): BrainState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultBrain()
    const parsed = JSON.parse(raw) as BrainState
    return {
      policy: { ...basePolicy(), ...parsed.policy },
      history: Array.isArray(parsed.history) ? parsed.history.slice(-40) : [],
    }
  } catch {
    return defaultBrain()
  }
}

export function saveBrain(state: BrainState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    /* ignore */
  }
}

function recentTrades(closed: ClosedTrade[], n: number): ClosedTrade[] {
  return [...closed].sort((a, b) => b.closedAt - a.closedAt).slice(0, n)
}

function lastNDaysNet(closed: ClosedTrade[], days: number): number {
  const cut = Date.now() - days * 86_400_000
  return (
    Math.round(
      closed
        .filter((t) => t.closedAt >= cut)
        .reduce((s, t) => s + t.pnlPips, 0) * 10,
    ) / 10
  )
}

export interface LearnContext {
  stats: SessionStatsState
  /** Live M1 ATR in pips (regime). */
  atrPips: number
  /** Optional hist EV from recent board sim. */
  histEvPips?: number | null
  histDailyPips?: number | null
}

/**
 * Recompute policy from outcomes + regime.
 * Conservative: never widen SL beyond SIMPLE.maxLossPips; never drop ADX below 22.
 */
export function learn(ctx: LearnContext, prev: BrainState = loadBrain()): BrainState {
  const closed = ctx.stats.closed
  const last8 = recentTrades(closed, 8)
  const last5 = recentTrades(closed, 5)
  const last3 = recentTrades(closed, 3)

  const rollingNet =
    Math.round(last8.reduce((s, t) => s + t.pnlPips, 0) * 10) / 10
  const wins = last8.filter((t) => t.pnlPips > 0).length
  const rollingWr = last8.length
    ? Math.round((wins / last8.length) * 1000) / 10
    : 0
  const day3 = lastNDaysNet(closed, 3)
  const day1 = lastNDaysNet(closed, 1)

  const next = basePolicy()
  next.tradesLearned = closed.length
  next.rollingNet = rollingNet
  next.rollingWr = rollingWr
  next.updatedAt = Date.now()
  next.version = (prev.policy.version || 1) + 1

  const lessons: string[] = []
  let mode: TraderMode = 'normal'

  // --- Regime: quiet tape → stricter / pause ---
  if (ctx.atrPips > 0 && ctx.atrPips < 1.35) {
    next.minAtrPips = Math.max(next.minAtrPips, 1.8)
    next.adxMin = Math.max(next.adxMin, 26)
    next.adxPrime = Math.max(next.adxPrime, 30)
    next.entryCooldownBars = Math.max(next.entryCooldownBars, 8)
    lessons.push(`低ボラATR${ctx.atrPips.toFixed(2)}→厳選`)
    mode = 'defend'
  } else if (ctx.atrPips >= 2.4) {
    // Volatile: keep SL, slightly faster BE
    next.beTriggerPips = 10
    next.beLockPips = 2
    lessons.push(`高ボラATR${ctx.atrPips.toFixed(2)}→BE早め`)
  }

  // --- Streak defense ---
  const streakLoss = last3.length >= 3 && last3.every((t) => t.pnlPips <= 0)
  if (streakLoss) {
    next.adxMin = Math.max(next.adxMin, 28)
    next.adxPrime = Math.max(next.adxPrime, 32)
    next.entryCooldownBars = Math.max(next.entryCooldownBars, 10)
    next.requireRsi = true
    next.requireWt = true
    next.requireDi = true
    lessons.push('3連敗→ADX引上げ・クール延長')
    mode = 'defend'
  }

  if (last5.length >= 5 && rollingNet <= -24) {
    next.adxMin = Math.max(next.adxMin, 28)
    next.dailyLossCapPips = Math.min(next.dailyLossCapPips, 24)
    next.maxHoldBars = Math.min(next.maxHoldBars, 60)
    lessons.push(`直近8本ネット${rollingNet}p→守勢`)
    mode = 'defend'
  }

  if (last8.length >= 6 && rollingWr < 40) {
    next.adxMin = Math.max(next.adxMin, 30)
    next.adxPrime = Math.max(next.adxPrime, 34)
    next.entryCooldownBars = Math.max(next.entryCooldownBars, 12)
    lessons.push(`勝率${rollingWr}%→超厳選`)
    mode = 'defend'
  }

  // Cold day / cold 3d → pause new risk
  if (day1 <= -SIMPLE.dailyLossCapPips) {
    next.paused = true
    next.pauseReason = `本日すでに${day1}p · 日次上限`
    lessons.push(next.pauseReason)
    mode = 'pause'
  } else if (day3 <= -40 && last8.length >= 5) {
    next.paused = true
    next.pauseReason = `3日で${day3}p · 一時休場`
    lessons.push(next.pauseReason)
    mode = 'pause'
  }

  // --- Auto session prune when weak ---
  const rows = summarizeBySession(ctx.stats)
  const autoOff: FxSession[] = []
  for (const r of rows) {
    if (r.trades >= 6 && (r.netPips <= -18 || (r.winRate < 40 && r.netPips < 0))) {
      autoOff.push(r.session)
      lessons.push(
        `${SESSION_PROFILES[r.session].labelJa}弱(${r.netPips.toFixed(0)}p)→自動停止`,
      )
    }
  }
  next.autoDisabledSessions = autoOff

  // --- Attack only when edge is clear (never loosen SL) ---
  if (
    !next.paused &&
    mode !== 'defend' &&
    last8.length >= 6 &&
    rollingNet >= 20 &&
    rollingWr >= 55 &&
    day3 >= 0
  ) {
    next.entryCooldownBars = Math.max(3, SIMPLE.entryCooldownBars - 1)
    next.beTriggerPips = 10
    next.beLockPips = 2
    lessons.push(`好調ネット+${rollingNet}p→攻勢(クール短縮・BE早め)`)
    mode = 'attack'
  }

  // Hist board feedback
  if (
    ctx.histDailyPips != null &&
    ctx.histDailyPips < 0 &&
    last8.length >= 4
  ) {
    next.adxMin = Math.max(next.adxMin, 26)
    if (mode === 'attack') mode = 'normal'
    lessons.push(`ヒスト日次${ctx.histDailyPips.toFixed(1)}p→慎重`)
  }

  if (lessons.length === 0) {
    lessons.push('基準Peakを維持 · 成績収集中')
  }

  next.mode = mode
  next.lesson = lessons.slice(0, 3).join(' · ')

  const history = [
    ...prev.history,
    {
      at: next.updatedAt,
      mode: next.mode,
      lesson: next.lesson,
      rollingNet: next.rollingNet,
    },
  ].slice(-40)

  const state: BrainState = { policy: next, history }
  saveBrain(state)
  return state
}

export function mergeDisabledSessions(
  manual: FxSession[],
  policy: PeakPolicy,
): FxSession[] {
  return [...new Set([...manual, ...policy.autoDisabledSessions])]
}

export function modeLabel(mode: TraderMode): string {
  switch (mode) {
    case 'attack':
      return '攻勢'
    case 'defend':
      return '守勢'
    case 'pause':
      return '休場学習'
    default:
      return '通常'
  }
}
