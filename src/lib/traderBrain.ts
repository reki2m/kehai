/**
 * KEHAI Trader Brain — self-learning Peak Drive policy.
 *
 * Learns from closed trades + live regime (ATR / streak).
 * Goal: maximize survival and edge (not a guarantee of "always win").
 */

import type { FxSession } from './apex'
import { SESSION_PROFILES } from './apex'
import {
  DESK_PACE_PER_PAIR,
  DESK_PACE_SOFT_CAP,
  DESK_PACE_TARGET,
} from './deskCore'
import type { PairId } from './pairs'
import { getPair } from './pairs'
import { adaptRiskFromAtr, SIMPLE } from './simpleSignal'
import type { ClosedTrade, SessionStatsState } from './sessionStats'
import {
  summarizeByPair,
  summarizeBySession,
  todayTradeCount,
} from './sessionStats'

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
  /**
   * Soft-avoid desk pairs from weak real results (downrank picks; not a hard block).
   */
  softAvoidPairs: PairId[]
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
    softAvoidPairs: [],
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

function lastNDaysNet(
  closed: ClosedTrade[],
  days: number,
  asOfMs = Date.now(),
): number {
  const cut = asOfMs - days * 86_400_000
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
  /** For walk-forward: treat this instant as "now". */
  asOfMs?: number
}

/**
 * Recompute policy from outcomes + regime.
 * Entry filters stay Peak-locked. Risk SL/TP follows ATR polarity
 * (ref ATR2→12/24) and outcome regime; cool / daily loss / pause still apply.
 */
export function learn(ctx: LearnContext, prev: BrainState = loadBrain()): BrainState {
  const asOf = ctx.asOfMs ?? Date.now()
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
  const day3 = lastNDaysNet(closed, 3, asOf)
  const day1 = lastNDaysNet(closed, 1, asOf)

  const next = basePolicy()
  next.tradesLearned = closed.length
  next.rollingNet = rollingNet
  next.rollingWr = rollingWr
  next.updatedAt = asOf
  next.entryCooldownBars = SIMPLE.entryCooldownBars

  const lessons: string[] = []
  let mode: TraderMode = 'normal'

  // Peak entry filters stay locked. SL/TP track ATR polarity around Peak 12/24.
  const adapted = adaptRiskFromAtr(ctx.atrPips, { refSl: SIMPLE.slPips })
  next.slPips = adapted.sl
  next.tpPips = adapted.tp
  next.dailyLossCapPips = adapted.sl
  next.beTriggerPips = adapted.sl
  next.beLockPips = 2
  if (ctx.atrPips > 0) {
    lessons.push(
      `ボラATR${ctx.atrPips.toFixed(2)}→SL${adapted.sl}/TP${adapted.tp}`,
    )
  }

  if (ctx.atrPips > 0 && ctx.atrPips < 1.2) {
    lessons.push(`低ボラ警戒`)
    mode = 'defend'
  } else if (ctx.atrPips >= 2.8) {
    lessons.push(`高ボラ·BE=SL`)
  }

  const streakLoss = last3.length >= 3 && last3.every((t) => t.pnlPips <= 0)
  if (streakLoss) {
    next.dailyLossCapPips = Math.min(
      next.dailyLossCapPips,
      SIMPLE.dailyLossCapPips,
    )
    lessons.push('3連敗→守勢')
    mode = 'defend'
  }

  if (last5.length >= 5 && rollingNet <= -24) {
    next.dailyLossCapPips = Math.min(
      next.dailyLossCapPips,
      SIMPLE.dailyLossCapPips,
    )
    lessons.push(`直近ネット${rollingNet}p→守勢`)
    mode = 'defend'
  }

  if (last8.length >= 8 && rollingWr < 35) {
    lessons.push(`勝率${rollingWr}%→守勢（Peakシグナル維持）`)
    mode = 'defend'
  }

  if (day1 <= -SIMPLE.dailyLossCapPips) {
    next.paused = true
    next.pauseReason = `本日すでに${day1}p · 日次上限`
    lessons.push(next.pauseReason)
    mode = 'pause'
  } else if (day3 <= -48 && last8.length >= 6) {
    next.paused = true
    next.pauseReason = `3日で${day3}p · 一時休場`
    lessons.push(next.pauseReason)
    mode = 'pause'
  }

  // Session weakness: suggest only (WF auto-prune cut Peak edge hard).
  next.autoDisabledSessions = []
  const rows = summarizeBySession(ctx.stats)
  for (const r of rows) {
    if (r.trades >= 12 && r.netPips <= -36 && r.winRate < 40) {
      lessons.push(
        `${SESSION_PROFILES[r.session].labelJa}弱(${r.netPips.toFixed(0)}p)·${r.trades}本→手動停止を検討`,
      )
      if (mode === 'normal') mode = 'defend'
    }
  }

  // Pair weakness → soft-avoid (downrank desk picks; operator still chooses).
  next.softAvoidPairs = []
  const pairRows = summarizeByPair(ctx.stats, undefined, (id) => {
    try {
      return getPair(id as PairId).label
    } catch {
      return id
    }
  })
  for (const r of pairRows) {
    if (r.weak) {
      next.softAvoidPairs.push(r.pairId as PairId)
      lessons.push(
        `${r.label}弱(${r.netPips >= 0 ? '+' : ''}${r.netPips}p/${r.trades}本)→推奨下げ`,
      )
      if (mode === 'normal') mode = 'defend'
    }
  }

  if (
    !next.paused &&
    mode !== 'defend' &&
    last8.length >= 8 &&
    rollingNet >= 24 &&
    rollingWr >= 55 &&
    day3 >= 0
  ) {
    next.beTriggerPips = 10
    next.beLockPips = 2
    next.entryCooldownBars = 12
    lessons.push(`好調ネット+${rollingNet}p→攻勢(BE早め)`)
    mode = 'attack'
  }

  if (
    ctx.histDailyPips != null &&
    ctx.histDailyPips < 0 &&
    last8.length >= 4 &&
    mode === 'attack'
  ) {
    mode = 'normal'
    next.beTriggerPips = SIMPLE.beTriggerPips
    next.beLockPips = SIMPLE.beLockPips
    next.entryCooldownBars = SIMPLE.entryCooldownBars
    lessons.push(`ヒスト日次${ctx.histDailyPips.toFixed(1)}p→攻勢キャンセル`)
  }

  // Desk pace: 5×1.6≈8 toward ~10; linked GOs mean do not stack blindly.
  const todayCount = todayTradeCount(ctx.stats)
  if (todayCount >= DESK_PACE_SOFT_CAP) {
    lessons.push(
      `本日${todayCount}本≥~${DESK_PACE_SOFT_CAP}·連動GOは重ねず選別`,
    )
    if (mode === 'attack') mode = 'normal'
  } else if (todayCount >= DESK_PACE_TARGET) {
    lessons.push(
      `本日${todayCount}本·目安${DESK_PACE_TARGET}(5×${DESK_PACE_PER_PAIR})到達·追加は厳選`,
    )
  }

  if (mode === 'defend' && !next.paused) {
    next.entryCooldownBars = Math.max(SIMPLE.entryCooldownBars, 30)
    lessons.push('守勢: cool30（本数制限なし）')
  }

  if (lessons.length === 0) {
    lessons.push('基準Peakを維持 · 本数制限なし')
  }

  next.mode = mode
  next.lesson = lessons.slice(0, 3).join(' · ')

  const fingerprint = [
    next.mode,
    next.paused,
    next.pauseReason,
    next.adxMin,
    next.adxPrime,
    next.minAtrPips,
    next.entryCooldownBars,
    next.maxHoldBars,
    next.slPips,
    next.tpPips,
    next.beTriggerPips,
    next.beLockPips,
    next.dailyLossCapPips,
    next.autoDisabledSessions.join(','),
    next.softAvoidPairs.join(','),
    next.lesson,
  ].join('|')
  const prevFp = [
    prev.policy.mode,
    prev.policy.paused,
    prev.policy.pauseReason,
    prev.policy.adxMin,
    prev.policy.adxPrime,
    prev.policy.minAtrPips,
    prev.policy.entryCooldownBars,
    prev.policy.maxHoldBars,
    prev.policy.slPips,
    prev.policy.tpPips,
    prev.policy.beTriggerPips,
    prev.policy.beLockPips,
    prev.policy.dailyLossCapPips,
    prev.policy.autoDisabledSessions.join(','),
    (prev.policy.softAvoidPairs ?? []).join(','),
    prev.policy.lesson,
  ].join('|')

  const changed = fingerprint !== prevFp
  next.version = changed
    ? (prev.policy.version || 1) + 1
    : prev.policy.version || 1
  if (!changed) next.updatedAt = prev.policy.updatedAt

  const history = changed
    ? [
        ...prev.history,
        {
          at: next.updatedAt,
          mode: next.mode,
          lesson: next.lesson,
          rollingNet: next.rollingNet,
        },
      ].slice(-40)
    : prev.history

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
