/**
 * One-file sync between the browser desk (localStorage) and the repo.
 * Export: Brain + Journal + SessionStats -> backtest/out/learn_export.json.
 */

import type { BrainState } from './traderBrain'
import type { JournalEntry } from './tradeJournal'
import type { SessionStatsState } from './sessionStats'

export interface LearnExport {
  app: 'kehai'
  kind: 'learn-export'
  version: 1
  exportedAt: string
  brain: BrainState
  journal: JournalEntry[]
  stats: SessionStatsState
  counts: { journal: number; closed: number; open: 0 | 1 }
}

export function buildLearnExport(input: {
  brain: BrainState
  journal: JournalEntry[]
  stats: SessionStatsState
  at?: number
}): LearnExport {
  return {
    app: 'kehai',
    kind: 'learn-export',
    version: 1,
    exportedAt: new Date(input.at ?? Date.now()).toISOString(),
    brain: input.brain,
    journal: input.journal,
    stats: input.stats,
    counts: {
      journal: input.journal.length,
      closed: input.stats.closed.length,
      open: input.stats.open ? 1 : 0,
    },
  }
}

export function serializeLearnExport(exp: LearnExport): string {
  return JSON.stringify(exp, null, 2)
}

export function downloadLearnExport(exp: LearnExport): void {
  const blob = new Blob([serializeLearnExport(exp)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'kehai-learn-export-' + exp.exportedAt.slice(0, 10) + '.json'
  a.click()
  URL.revokeObjectURL(url)
}

export type LearnExportParse =
  | { ok: true; data: LearnExport }
  | { ok: false; reason: string }

export function parseLearnExport(text: string): LearnExportParse {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return { ok: false, reason: 'JSONが読めません' }
  }
  if (typeof v !== 'object' || v == null) {
    return { ok: false, reason: 'kehai学習書き出しではありません' }
  }
  const o = v as Partial<LearnExport>
  if (o.app !== 'kehai' || o.kind !== 'learn-export') {
    return { ok: false, reason: 'kehai学習書き出しではありません' }
  }
  const brain = o.brain as Partial<BrainState> | undefined
  const stats = o.stats as Partial<SessionStatsState> | undefined
  if (!brain || typeof brain !== 'object' || !brain.policy) {
    return { ok: false, reason: '脳データがありません' }
  }
  if (!Array.isArray(o.journal)) {
    return { ok: false, reason: 'ジャーナルがありません' }
  }
  if (!stats || !Array.isArray(stats.closed)) {
    return { ok: false, reason: '成績データがありません' }
  }
  const data: LearnExport = {
    app: 'kehai',
    kind: 'learn-export',
    version: 1,
    exportedAt:
      typeof o.exportedAt === 'string' ? o.exportedAt : new Date(0).toISOString(),
    brain: brain as BrainState,
    journal: o.journal,
    stats: {
      open: (stats.open ?? null) as SessionStatsState['open'],
      closed: stats.closed,
      disabledSessions: Array.isArray(stats.disabledSessions)
        ? stats.disabledSessions
        : [],
    } as SessionStatsState,
    counts: o.counts ?? {
      journal: o.journal.length,
      closed: stats.closed.length,
      open: 0,
    },
  }
  return { ok: true, data }
}
