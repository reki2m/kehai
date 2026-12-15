/**
 * Lab standard operating ritual:
 *  - Morning checklist: sync · lag · defend · day-loss cap
 *  - Weekend one-screen review: shadow vs fill + ops health
 */

import type { LabCoreState } from './labCoreStore'
import type { LabLearnOverlay } from './labLearn'
import type { LabJournalTrade } from './labJournal'
import type { LabManualEntry } from './labManual'
import type { LabSyncMeta } from './labCloudSync'
import { loadSyncKey } from './labCloudSync'
import { buildLabDeskScorecard } from './labDeskScore'
import { fullSpanSummaryLine } from './labFullSpanPrior'
import {
  buildLabWeeklyReport,
  type LabWeeklyReport,
} from './labWeeklyReport'
import {
  jstKeyFromSec,
  rollupWindows,
  type LedgerTrade,
} from './shadowLedger'

export type RitualCheckLevel = 'ok' | 'warn' | 'ng'

export interface RitualCheckItem {
  id: 'sync' | 'lag' | 'defend' | 'dayCap'
  label: string
  level: RitualCheckLevel
  detail: string
}

export type LabRitualMode = 'morning' | 'weekend'

const ACK_KEY = 'kehai-lab-morning-ack-v1'

export function jstWeekday(nowMs: number): number {
  const wd = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    weekday: 'short',
  }).format(new Date(nowMs))
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  }
  return map[wd] ?? 1
}

/** Sat/Sun JST → weekend review; otherwise morning checklist. */
export function labRitualMode(nowMs: number = Date.now()): LabRitualMode {
  const d = jstWeekday(nowMs)
  return d === 0 || d === 6 ? 'weekend' : 'morning'
}

export function loadMorningAck(): string | null {
  try {
    return localStorage.getItem(ACK_KEY)
  } catch {
    return null
  }
}

export function saveMorningAck(dayKey: string): void {
  try {
    localStorage.setItem(ACK_KEY, dayKey)
  } catch {
    /* ignore */
  }
}

export function buildMorningChecklist(input: {
  shadow: readonly LedgerTrade[]
  learn: LabLearnOverlay
  syncMeta: LabSyncMeta
  liveLagSec: number | null
  nowMs?: number
}): {
  dayKey: string
  items: RitualCheckItem[]
  allOk: boolean
  acked: boolean
} {
  const now = input.nowMs ?? Date.now()
  const dayKey = jstKeyFromSec(Math.floor(now / 1000))
  const roll = rollupWindows(input.shadow, now)
  const key = typeof localStorage !== 'undefined' ? loadSyncKey() : null
  const items: RitualCheckItem[] = []

  // Sync — local-only is fine (no Upstash / no sync key required).
  if (!key) {
    items.push({
      id: 'sync',
      label: '同期',
      level: 'ok',
      detail: 'ローカル運用（クラウド未使用でOK）',
    })
  } else if (input.syncMeta.lastError) {
    // Cloud errors are soft when file export still works.
    items.push({
      id: 'sync',
      label: '同期',
      level: 'warn',
      detail: `クラウド不通: ${input.syncMeta.lastError} · ファイル同期で可`,
    })
  } else if (
    input.syncMeta.lastPullAt != null &&
    jstKeyFromSec(Math.floor(input.syncMeta.lastPullAt / 1000)) === dayKey
  ) {
    items.push({
      id: 'sync',
      label: '同期',
      level: 'ok',
      detail: '本日すでに同期済み',
    })
  } else {
    items.push({
      id: 'sync',
      label: '同期',
      level: 'ok',
      detail: 'キーあり · 任意で「今すぐ同期」またはファイル書き出し',
    })
  }

  // Lag
  const lag = input.liveLagSec
  if (lag == null) {
    items.push({
      id: 'lag',
      label: '遅れ',
      level: 'warn',
      detail: 'ライブ遅れ未取得',
    })
  } else if (lag > 30) {
    items.push({
      id: 'lag',
      label: '遅れ',
      level: 'ng',
      detail: `${lag}秒 · 成行1分が厳しい`,
    })
  } else if (lag > 15) {
    items.push({
      id: 'lag',
      label: '遅れ',
      level: 'warn',
      detail: `${lag}秒 · 注意`,
    })
  } else {
    items.push({
      id: 'lag',
      label: '遅れ',
      level: 'ok',
      detail: `${lag}秒 · 問題なし`,
    })
  }

  // Defend
  if (input.learn.pauseNewSignals) {
    items.push({
      id: 'defend',
      label: '守勢',
      level: 'ng',
      detail: `通知一時停止中${input.learn.pauseReason ? `（${input.learn.pauseReason}）` : ''}${input.learn.resumeHint ? ` · ${input.learn.resumeHint}` : ''}`,
    })
  } else if (input.learn.mode === 'defend') {
    items.push({
      id: 'defend',
      label: '守勢',
      level: 'warn',
      detail: `モード defend · 日次上限 ${input.learn.dayLossCap ?? '—'}p`,
    })
  } else {
    items.push({
      id: 'defend',
      label: '守勢',
      level: 'ok',
      detail: `モード ${input.learn.mode} · 通知オープン`,
    })
  }

  // Day cap
  const cap = input.learn.dayLossCap
  const todayNet = roll.today.netPips
  if (cap == null) {
    items.push({
      id: 'dayCap',
      label: '本日上限',
      level: 'warn',
      detail: '日次上限オフ',
    })
  } else {
    const remain = Math.round((cap + todayNet) * 10) / 10
    if (todayNet <= -cap) {
      items.push({
        id: 'dayCap',
        label: '本日上限',
        level: 'ng',
        detail: `本日 ${todayNet}p · 上限 −${cap}p 到達`,
      })
    } else if (remain <= 20) {
      items.push({
        id: 'dayCap',
        label: '本日上限',
        level: 'warn',
        detail: `本日 ${todayNet > 0 ? '+' : ''}${todayNet}p · 残り余裕 ${remain}p`,
      })
    } else {
      items.push({
        id: 'dayCap',
        label: '本日上限',
        level: 'ok',
        detail: `本日 ${todayNet > 0 ? '+' : ''}${todayNet}p · 上限 −${cap}p（余裕 ${remain}p）`,
      })
    }
  }

  const allOk = items.every((i) => i.level === 'ok')
  const acked = loadMorningAck() === dayKey
  return { dayKey, items, allOk, acked }
}

export interface WeekendReview {
  mode: 'weekend'
  week: LabWeeklyReport
  morning: ReturnType<typeof buildMorningChecklist>
  coreSummary: string
  learnSummary: string
  headlines: string[]
}

export function buildWeekendReview(input: {
  shadow: readonly LedgerTrade[]
  journal: readonly LabJournalTrade[]
  manual: readonly LabManualEntry[]
  learn: LabLearnOverlay
  core: LabCoreState
  syncMeta: LabSyncMeta
  liveLagSec: number | null
  nowMs?: number
}): WeekendReview {
  const now = input.nowMs ?? Date.now()
  const week = buildLabWeeklyReport({
    shadow: input.shadow,
    journal: input.journal,
    manual: input.manual,
    nowMs: now,
  })
  const morning = buildMorningChecklist({
    shadow: input.shadow,
    learn: input.learn,
    syncMeta: input.syncMeta,
    liveLagSec: input.liveLagSec,
    nowMs: now,
  })
  const coreSummary = `コア N${input.core.delta.n}/SL${input.core.delta.sl}/TP${input.core.delta.tp} · ${input.core.reasons[0] ?? 'ロック'}`
  const learnSummary = `学習 [${input.learn.mode}] 待機${input.learn.standbyPips}p · 日次上限 ${input.learn.dayLossCap ?? '—'}p`
  const headlines = [
    buildLabDeskScorecard().summaryLine,
    fullSpanSummaryLine(),
    ...week.lessons.slice(0, 2),
    ...morning.items
      .filter((i) => i.level !== 'ok')
      .map((i) => `${i.label}: ${i.detail}`),
  ].slice(0, 6)
  if (headlines.length === 0) {
    headlines.push('週末レビュー: 大きなずれなし · 来週も同フロー')
  }
  return {
    mode: 'weekend',
    week,
    morning,
    coreSummary,
    learnSummary,
    headlines,
  }
}
