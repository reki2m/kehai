/**
 * Persistent real-trade learning journal (localStorage).
 * Accumulates closes + brain lessons for forward review / export.
 */

import type { ClosedTrade } from './sessionStats'
import type { PeakPolicy, TraderMode } from './traderBrain'

const STORAGE_KEY = 'kehai-trade-journal-v1'
const MAX = 2000

export interface JournalEntry {
  id: string
  at: number
  kind: 'trade' | 'learn' | 'note'
  /** Human-readable line. */
  text: string
  trade?: ClosedTrade
  mode?: TraderMode
  lesson?: string
  rollingNet?: number
  atrPips?: number
  policy?: Pick<
    PeakPolicy,
    | 'adxMin'
    | 'adxPrime'
    | 'entryCooldownBars'
    | 'maxTradesPerDay'
    | 'maxHoldBars'
    | 'beTriggerPips'
    | 'beLockPips'
    | 'dailyLossCapPips'
    | 'paused'
    | 'autoDisabledSessions'
  >
}

export function loadJournal(): JournalEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as JournalEntry[]
    return Array.isArray(parsed) ? parsed.slice(-MAX) : []
  } catch {
    return []
  }
}

export function saveJournal(entries: JournalEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(-MAX)))
  } catch {
    /* ignore */
  }
}

export function appendJournal(entry: Omit<JournalEntry, 'id'>): JournalEntry[] {
  const next = [
    ...loadJournal(),
    { ...entry, id: `${entry.at}-${Math.random().toString(36).slice(2, 8)}` },
  ].slice(-MAX)
  saveJournal(next)
  return next
}

export function clearJournal(): void {
  saveJournal([])
}

export function exportJournalJson(entries: JournalEntry[] = loadJournal()): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      count: entries.length,
      entries,
    },
    null,
    2,
  )
}

export function exportJournalCsv(entries: JournalEntry[] = loadJournal()): string {
  const header = 'id,at,kind,text,mode,rollingNet,atrPips,side,exit,pnlPips,session,pairId'
  const rows = entries.map((e) => {
    const t = e.trade
    return [
      e.id,
      new Date(e.at).toISOString(),
      e.kind,
      JSON.stringify(e.text),
      e.mode ?? '',
      e.rollingNet ?? '',
      e.atrPips ?? '',
      t?.side ?? '',
      t?.exit ?? '',
      t?.pnlPips ?? '',
      t?.session ?? '',
      t?.pairId ?? '',
    ].join(',')
  })
  return [header, ...rows].join('\n')
}

export function journalTradeLine(t: ClosedTrade): string {
  const sign = t.pnlPips >= 0 ? '+' : ''
  const slip =
    t.slipPips > 0 ? ` · ズレ${t.slipPips}p` : ''
  const fill =
    t.actualEntry != null
      ? ` · 約定${t.actualEntry}${t.actualExit != null ? `→${t.actualExit}` : ''}`
      : ''
  return `${t.side} ${t.exit} ${sign}${t.pnlPips}p · ${t.session} · ${t.pairId}${slip}${fill}`
}
