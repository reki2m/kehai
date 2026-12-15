/**
 * Autonomous lab learning — soft knobs only (never rewrite locked N/SL/TP core).
 * Learns from operator journal + shadow rollup so late/time-up trades still teach.
 *
 * Defend enter / exit (pauseNewSignals):
 *  Enter: day-loss cap hit · bad manual EV · 10-day health stop
 *  Exit:  JST day rollover clears day-loss · 直近3日影プラスで再開 ·
 *         manual EV recovered (avgNet > 0)
 * Soft defend (no pause): month ≤ −50p tightens dayLossCap early.
 */

import { LAB_DONCHIAN_SPEC, type DonchianSpec } from './labDonchian'
import {
  fullSpanSeasonalTighten,
  fullSpanSeedLessons,
  fullSpanSuggestsDefend,
  fullSpanSummaryLine,
} from './labFullSpanPrior'
import {
  labJournalStats,
  type LabJournalTrade,
} from './labJournal'
import type { LedgerTrade } from './shadowLedger'
import {
  dailySeries,
  jstKeyFromSec,
  rollupWindows,
  strategyHealth,
} from './shadowLedger'

export interface LabLearnOverlay {
  /** Applied standby band (pips). */
  standbyPips: number
  /** Applied day-loss pause (pips). null = off. */
  dayLossCap: number | null
  /** When true, suppress new lab signal announces (defend). */
  pauseNewSignals: boolean
  /** Why announces are paused (null when open). */
  pauseReason: string | null
  /** How / when pause clears. */
  resumeHint: string | null
  /** JST day key when pause first engaged. */
  pausedAtDay: string | null
  mode: 'normal' | 'defend' | 'expand'
  lessons: string[]
  updatedAt: number
  tradesLearned: number
}

const KEY = 'kehai-lab-learn-v1'
/** Soft defend: tighten day cap before hard month bleed. */
const MONTH_SOFT = -50
const MONTH_HARD = -80
/** Resume when last N JST days are net positive with enough samples. */
const RESUME_DAYS = 3
const RESUME_MIN_TRADES = 5

export function defaultLabLearn(): LabLearnOverlay {
  return {
    standbyPips: LAB_DONCHIAN_SPEC.standbyPips,
    dayLossCap: LAB_DONCHIAN_SPEC.dayLossCap,
    pauseNewSignals: false,
    pauseReason: null,
    resumeHint: null,
    pausedAtDay: null,
    mode: 'normal',
    lessons: [fullSpanSummaryLine(), 'ロック仕様を基準に学習中'],
    updatedAt: 0,
    tradesLearned: 0,
  }
}

function jstMonth(nowMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
  }).formatToParts(new Date(nowMs))
  const m = parts.find((p) => p.type === 'month')?.value
  return m ? Number(m) : 1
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
  prev?: LabLearnOverlay | null
}

function lastDaysShadow(
  shadow: readonly LedgerTrade[],
  days: number,
  nowMs: number,
): { net: number; n: number } {
  const series = dailySeries(shadow, days, nowMs)
  return {
    net: Math.round(series.reduce((s, d) => s + d.net, 0) * 10) / 10,
    n: series.reduce((s, d) => s + d.n, 0),
  }
}

/**
 * Recompute soft overlay. Core Donchian N/ATR/cool/SL/TP/hold stay locked.
 * Uses recent journal (incl. late / after time-up) and shadow month health.
 */
export function learnLab(input: LabLearnInput): LabLearnOverlay {
  const now = input.nowMs ?? Date.now()
  const todayKey = jstKeyFromSec(Math.floor(now / 1000))
  const j = labJournalStats(input.journal, 30)
  const shadow = rollupWindows(input.shadow, now)
  const health = strategyHealth(input.shadow, now)
  const trail = lastDaysShadow(input.shadow, RESUME_DAYS, now)
  const lessons: string[] = [...fullSpanSeedLessons(2)]
  let mode: LabLearnOverlay['mode'] = 'normal'
  let standbyPips = LAB_DONCHIAN_SPEC.standbyPips
  let dayLossCap = LAB_DONCHIAN_SPEC.dayLossCap

  // 2020–26 seasonal prior (e.g. Aug weak) → soft defend before live bleed.
  const calMonth = jstMonth(now)
  if (fullSpanSeasonalTighten(calMonth)) {
    dayLossCap = Math.min(dayLossCap ?? 96, 64)
    lessons.push(`2020-26季節弱月(${calMonth}月)→日次上限を先に締める`)
    mode = 'defend'
  }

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

  // Soft month defend before hard bleed (does not by itself pause announces).
  // Also match 2020–26 weak-month fingerprints (low win + flat/neg).
  const spanDefend = fullSpanSuggestsDefend({
    monthNet: shadow.month.netPips,
    winPct: shadow.month.winRate,
    n: shadow.month.n,
  })
  if (
    (shadow.month.n >= 8 && shadow.month.netPips <= MONTH_SOFT) ||
    spanDefend
  ) {
    dayLossCap = Math.min(dayLossCap ?? 96, 64)
    lessons.push(
      spanDefend && !(shadow.month.netPips <= MONTH_SOFT)
        ? `2020-26弱月指紋に近い（月${shadow.month.netPips}p）→日次上限を締める`
        : `影の月間${shadow.month.netPips}p≤${MONTH_SOFT}→日次上限を先に締める`,
    )
    mode = 'defend'
  }
  if (shadow.month.n >= 10 && shadow.month.netPips <= MONTH_HARD) {
    dayLossCap = Math.min(dayLossCap ?? 96, 48)
    lessons.push(`影の月間${shadow.month.netPips}p→守勢強化`)
    mode = 'defend'
  }

  // ---- pause enter ----
  let pause = false
  let pauseReason: string | null = null

  const dayLossHit =
    dayLossCap != null &&
    shadow.today.n >= 1 &&
    shadow.today.netPips <= -dayLossCap
  if (dayLossHit) {
    pause = true
    pauseReason = `日次上限（本日${shadow.today.netPips}p≤−${dayLossCap}）`
  }

  const evBad = j.closedN >= 8 && j.avgNet != null && j.avgNet <= -2
  if (evBad) {
    pause = true
    pauseReason = pauseReason
      ? `${pauseReason} · 手動EV ${j.avgNet}p`
      : `手動EV ${j.avgNet}p`
  }

  if (health.level === 'stop') {
    pause = true
    pauseReason = pauseReason
      ? `${pauseReason} · 健康度ストップ`
      : `影健康度ストップ（10日${health.net}p）`
  }

  // ---- pause exit ----
  const evRecovered = j.closedN >= 8 && j.avgNet != null && j.avgNet > 0
  const trailRecovered = trail.net > 0 && trail.n >= RESUME_MIN_TRADES
  const newJstDay =
    input.prev?.pausedAtDay != null && input.prev.pausedAtDay < todayKey

  let resumeHint: string | null = null
  if (pause) {
    if (dayLossHit) {
      resumeHint = 'JST翌日0時で日次上限は自動解除'
    } else if (evBad) {
      resumeHint = '手動EV回復、または直近3日影プラスで再開'
    } else {
      resumeHint = '直近3日影プラス、または健康度回復で再開'
    }
  }

  // Day-loss: only holds while today is breached (JST rollover clears).
  // Other pauses: clear on 3-day shadow recovery or EV recovery.
  // Fresh JST day: clear non-day-loss pause once so announces can try again.
  if (pause && !dayLossHit) {
    if (trailRecovered) {
      pause = false
      pauseReason = null
      resumeHint = null
      lessons.push(
        `直近${RESUME_DAYS}日影 +${trail.net}p（${trail.n}本）→通知再開`,
      )
      if (mode === 'defend' && shadow.month.netPips > MONTH_SOFT) {
        mode = 'normal'
      }
    } else if (evRecovered && health.level !== 'stop') {
      pause = false
      pauseReason = null
      resumeHint = null
      lessons.push(`手動EV +${j.avgNet}p→通知再開`)
    } else if (newJstDay && health.level !== 'stop' && !evBad) {
      pause = false
      pauseReason = null
      resumeHint = null
      lessons.push('JST日付更新→通知を一旦再開')
    }
  }

  if (pause && pauseReason) {
    lessons.push(`守勢一時停止: ${pauseReason}`)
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

  if (resumeHint) {
    lessons.push(`再開条件: ${resumeHint}`)
  }

  if (lessons.length === 0) {
    lessons.push('履歴蓄積中 · ロック仕様を維持')
  }

  let pausedAtDay: string | null = null
  if (pause) {
    pausedAtDay =
      input.prev?.pauseNewSignals && input.prev.pausedAtDay
        ? input.prev.pausedAtDay
        : todayKey
  }

  return {
    standbyPips: Math.round(standbyPips * 10) / 10,
    dayLossCap,
    pauseNewSignals: pause,
    pauseReason,
    resumeHint,
    pausedAtDay,
    mode,
    lessons: lessons.slice(0, 8),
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
