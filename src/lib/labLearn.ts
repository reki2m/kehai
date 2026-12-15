/**
 * Autonomous lab learning — soft knobs only (never rewrite locked N/SL/TP core).
 * Learns from operator journal + shadow rollup so late/time-up trades still teach.
 */

import { LAB_DONCHIAN_SPEC, type DonchianSpec } from './labDonchian'
import {
  labJournalStats,
  type LabJournalTrade,
} from './labJournal'
import type { LedgerTrade } from './shadowLedger'
import { rollupWindows } from './shadowLedger'

export interface LabLearnOverlay {
  /** Applied standby band (pips). */
  standbyPips: number
  /** Applied day-loss pause (pips). null = off. */
  dayLossCap: number | null
  /** When true, suppress new lab signal announces (defend). */
  pauseNewSignals: boolean
  mode: 'normal' | 'defend' | 'expand'
  lessons: string[]
  updatedAt: number
  tradesLearned: number
}

const KEY = 'kehai-lab-learn-v1'

export function defaultLabLearn(): LabLearnOverlay {
  return {
    standbyPips: LAB_DONCHIAN_SPEC.standbyPips,
    dayLossCap: LAB_DONCHIAN_SPEC.dayLossCap,
    pauseNewSignals: false,
    mode: 'normal',
    lessons: ['ロック仕様を基準に学習中'],
    updatedAt: 0,
    tradesLearned: 0,
  }
}

export function loadLabLearn(): LabLearnOverlay {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultLabLearn()
    return { ...defaultLabLearn(), ...(JSON.parse(raw) as LabLearnOverlay) }
  } catch {
    return defaultLabLearn()
  }
}

export function saveLabLearn(o: LabLearnOverlay): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(o))
  } catch {
    /* ignore */
  }
}

export interface LabLearnInput {
  journal: readonly LabJournalTrade[]
  shadow: readonly LedgerTrade[]
  nowMs?: number
}

/**
 * Recompute soft overlay. Core Donchian N/ATR/cool/SL/TP/hold stay locked.
 * Uses recent journal (incl. late / after time-up) and shadow month health.
 */
export function learnLab(input: LabLearnInput): LabLearnOverlay {
  const now = input.nowMs ?? Date.now()
  const j = labJournalStats(input.journal, 30)
  const shadow = rollupWindows(input.shadow, now)
  const lessons: string[] = []
  let mode: LabLearnOverlay['mode'] = 'normal'
  let standbyPips = LAB_DONCHIAN_SPEC.standbyPips
  let dayLossCap = LAB_DONCHIAN_SPEC.dayLossCap
  let pauseNewSignals = false

  const closed = input.journal
    .filter((t) => t.status === 'closed' && t.netPips != null)
    .slice(-20)
  const lateClosed = closed.filter((t) => t.lateEntry || t.afterTimeUp)
  if (lateClosed.length >= 3) {
    const lateNet = lateClosed.reduce((s, t) => s + (t.netPips ?? 0), 0)
    lessons.push(
      `遅延/時間切れ後 ${lateClosed.length}本 ネット${lateNet > 0 ? '+' : ''}${lateNet.toFixed(1)}p`,
    )
    if (lateNet < -20) {
      standbyPips = Math.min(6, standbyPips + 1)
      lessons.push('遅延エントリーが重い→待機帯を広げて早めに構える')
      mode = 'defend'
    } else if (lateNet > 15) {
      lessons.push('遅延でもプラス→履歴を継続採取')
      mode = 'expand'
    }
  }

  if (j.closedN >= 8 && j.winRate != null && j.winRate < 40) {
    dayLossCap = Math.min(dayLossCap ?? 96, 64)
    lessons.push(`手動勝率${j.winRate}%→日次ロス上限を厳しく`)
    mode = 'defend'
  }

  if (j.closedN >= 8 && j.avgNet != null && j.avgNet <= -2) {
    pauseNewSignals = true
    lessons.push(`手動EV ${j.avgNet}p→新規ラボ通知を一時停止`)
    mode = 'defend'
  }

  if (shadow.month.n >= 10 && shadow.month.netPips <= -80) {
    dayLossCap = Math.min(dayLossCap ?? 96, 48)
    lessons.push(`影の月間${shadow.month.netPips}p→守勢`)
    mode = 'defend'
  }

  if (
    dayLossCap != null &&
    shadow.today.n >= 1 &&
    shadow.today.netPips <= -dayLossCap
  ) {
    pauseNewSignals = true
    lessons.push(
      `本日影 ${shadow.today.netPips}p ≤ −${dayLossCap}p→新規通知を一時停止`,
    )
    mode = 'defend'
  }

  if (shadow.month.n >= 15 && shadow.month.netPips >= 60 && mode !== 'defend') {
    standbyPips = Math.max(2.5, standbyPips - 0.5)
    lessons.push('影が好調→待機帯を少し狭めて感度アップ')
    mode = 'expand'
  }

  if (j.openN >= 1) {
    lessons.push(`未決済 ${j.openN}本（時間切れ後も含む）を追跡中`)
  }

  if (lessons.length === 0) {
    lessons.push('履歴蓄積中 · ロック仕様を維持')
  }

  return {
    standbyPips: Math.round(standbyPips * 10) / 10,
    dayLossCap,
    pauseNewSignals,
    mode,
    lessons: lessons.slice(0, 6),
    updatedAt: now,
    tradesLearned: j.n + shadow.all.n,
  }
}

/** Spec used for live UI / announces (shadow engine stays on LAB_DONCHIAN_SPEC). */
export function applyLabLearn(
  base: DonchianSpec,
  overlay: LabLearnOverlay,
): DonchianSpec {
  return {
    ...base,
    standbyPips: overlay.standbyPips,
    dayLossCap: overlay.dayLossCap,
  }
}
