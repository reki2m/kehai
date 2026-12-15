/**
 * Weekly shadow-vs-fill report: side-by-side nets and the gap from
 * late entry, after time-up, and slippage.
 */

import { jstKeyFromSec, type LedgerTrade } from './shadowLedger'
import type { LabJournalTrade } from './labJournal'
import { slipPips, type LabManualEntry } from './labManual'

export interface LabWeekBucket {
  n: number
  net: number
  wins: number
  winRate: number | null
}

export interface LabWeeklyReport {
  /** JST ISO-like week label, e.g. 2026-W51 */
  weekKey: string
  /** Inclusive JST day keys covered */
  fromDay: string
  toDay: string
  fromSec: number
  toSec: number
  shadow: LabWeekBucket
  fill: LabWeekBucket & { openN: number }
  /** fill.net − shadow.net (negative = you trailed the shadow) */
  gapPips: number
  late: LabWeekBucket
  afterTimeUp: LabWeekBucket
  onTime: LabWeekBucket
  slip: { avg: number | null; n: number }
  react: { avgSec: number | null; within60: number | null; n: number }
  matched: number
  lessons: string[]
}

const MATCH_SEC = 180

function emptyBucket(): LabWeekBucket {
  return { n: 0, net: 0, wins: 0, winRate: null }
}

function finish(b: LabWeekBucket): LabWeekBucket {
  return {
    n: b.n,
    net: Math.round(b.net * 10) / 10,
    wins: b.wins,
    winRate: b.n ? Math.round((b.wins / b.n) * 1000) / 10 : null,
  }
}

function addTrade(b: LabWeekBucket, net: number): void {
  b.n += 1
  b.net += net
  if (net > 0) b.wins += 1
}

/** JST Monday 00:00 → next Monday 00:00 (unix sec). */
export function jstWeekRange(nowMs: number = Date.now()): {
  fromSec: number
  toSec: number
  weekKey: string
  fromDay: string
  toDay: string
} {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  })
  const parts = fmt.formatToParts(new Date(nowMs))
  const y = Number(parts.find((p) => p.type === 'year')?.value)
  const m = Number(parts.find((p) => p.type === 'month')?.value)
  const d = Number(parts.find((p) => p.type === 'day')?.value)
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon'
  const wdMap: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  }
  const offset = wdMap[wd] ?? 0
  // Noon JST on calendar day, then step back to Monday — avoids DST issues (JST has none).
  const noonUtc = Date.UTC(y, m - 1, d, 3, 0, 0) // 12:00 JST
  const mondayNoon = noonUtc - offset * 86400_000
  const fromSec = Math.floor(mondayNoon / 1000) - 12 * 3600 // Monday 00:00 JST
  const toSec = fromSec + 7 * 86400
  const fromDay = jstKeyFromSec(fromSec)
  const toDay = jstKeyFromSec(toSec - 1)
  const weekKey = isoWeekKeyJst(fromSec)
  return { fromSec, toSec, weekKey, fromDay, toDay }
}

/** ISO week number from a unix sec interpreted in JST. */
function isoWeekKeyJst(sec: number): string {
  const day = jstKeyFromSec(sec) // YYYY-MM-DD
  const [ys, ms, ds] = day.split('-').map(Number)
  const utc = Date.UTC(ys!, ms! - 1, ds!)
  const date = new Date(utc)
  // ISO: Thursday-based week
  const dayNum = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

function inWeek(sec: number, fromSec: number, toSec: number): boolean {
  return sec >= fromSec && sec < toSec
}

function sameSignal(
  j: LabJournalTrade,
  s: LedgerTrade,
): boolean {
  if (j.side !== s.side) return false
  const sig = s.signalTime ?? s.entryTime - 60
  if (Math.abs(j.signalTime - sig) <= MATCH_SEC) return true
  if (Math.abs(j.entryTime - s.entryTime) <= MATCH_SEC) return true
  return false
}

export function buildLabWeeklyReport(input: {
  shadow: readonly LedgerTrade[]
  journal: readonly LabJournalTrade[]
  manual?: readonly LabManualEntry[]
  nowMs?: number
}): LabWeeklyReport {
  const now = input.nowMs ?? Date.now()
  const { fromSec, toSec, weekKey, fromDay, toDay } = jstWeekRange(now)

  const shadowWeek = input.shadow.filter((t) =>
    inWeek(t.exitTime, fromSec, toSec),
  )
  const journalWeek = input.journal.filter((t) => {
    const tSec = t.exitTime ?? t.entryTime
    return inWeek(tSec, fromSec, toSec)
  })
  const closed = journalWeek.filter(
    (t) => t.status === 'closed' && t.netPips != null,
  )
  const openN = journalWeek.filter((t) => t.status === 'open').length

  const shadowB = emptyBucket()
  for (const t of shadowWeek) addTrade(shadowB, t.netPips)

  const fillB = emptyBucket()
  const lateB = emptyBucket()
  const afterB = emptyBucket()
  const onTimeB = emptyBucket()
  for (const t of closed) {
    const net = t.netPips ?? 0
    addTrade(fillB, net)
    if (t.afterTimeUp) addTrade(afterB, net)
    else if (t.lateEntry) addTrade(lateB, net)
    else addTrade(onTimeB, net)
  }

  // Slippage: prefer manual fills; else journal entry vs matched shadow entry.
  const slips: number[] = []
  const reacts: number[] = []
  const manualWeek = (input.manual ?? []).filter((m) =>
    inWeek(m.ackAt, fromSec, toSec),
  )
  for (const m of manualWeek) {
    const s = slipPips(m)
    if (s != null) slips.push(s)
    reacts.push(Math.max(0, m.ackAt - m.actionableAt))
  }
  let matched = 0
  if (slips.length === 0) {
    for (const j of closed) {
      const hit = shadowWeek.find((s) => sameSignal(j, s))
      if (!hit || hit.entry == null || !(j.entryPrice > 0)) continue
      matched += 1
      const raw =
        j.side === 'BUY'
          ? j.entryPrice - hit.entry
          : hit.entry - j.entryPrice
      slips.push(Math.round((raw / j.pip) * 10) / 10)
      reacts.push(Math.max(0, j.entryTime - j.actionableAt))
    }
  } else {
    matched = slips.length
  }

  const shadow = finish(shadowB)
  const fill = { ...finish(fillB), openN }
  const gapPips = Math.round((fill.net - shadow.net) * 10) / 10
  const late = finish(lateB)
  const afterTimeUp = finish(afterB)
  const onTime = finish(onTimeB)

  const avg = (a: number[]) =>
    a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 10) / 10 : null
  const avgSec = (a: number[]) =>
    a.length ? Math.round(a.reduce((s, x) => s + x, 0) / a.length) : null

  const lessons: string[] = []
  if (shadow.n === 0 && fill.n === 0) {
    lessons.push('今週はまだ影・約定ともサンプルなし')
  } else {
    if (gapPips <= -15) {
      lessons.push(
        `影より ${Math.abs(gapPips)}p 遅れ · 遅延/スベリ/時間切れ後を優先点検`,
      )
    } else if (gapPips >= 10) {
      lessons.push(`影より +${gapPips}p · 約定が影を上回っている`)
    } else {
      lessons.push(`影との差 ${gapPips > 0 ? '+' : ''}${gapPips}p · 概ね追随`)
    }
    if (late.n >= 2 && late.net < 0) {
      lessons.push(
        `遅延 ${late.n}本 ${late.net}p · 成行1分内を意識`,
      )
    }
    if (afterTimeUp.n >= 1) {
      lessons.push(
        `時間切れ後 ${afterTimeUp.n}本 ${afterTimeUp.net > 0 ? '+' : ''}${afterTimeUp.net}p`,
      )
    }
    if (slips.length >= 3 && (avg(slips) ?? 0) >= 1) {
      lessons.push(`スベリ平均 +${avg(slips)}p · 指値/板を確認`)
    }
    if (reacts.length >= 3 && (avgSec(reacts) ?? 0) > 60) {
      lessons.push(`反応平均 ${avgSec(reacts)}秒 · 目標60秒以内`)
    }
  }

  return {
    weekKey,
    fromDay,
    toDay,
    fromSec,
    toSec,
    shadow,
    fill,
    gapPips,
    late,
    afterTimeUp,
    onTime,
    slip: { avg: avg(slips), n: slips.length },
    react: {
      avgSec: avgSec(reacts),
      within60: reacts.length
        ? Math.round(
            (reacts.filter((x) => x <= 60).length / reacts.length) * 100,
          )
        : null,
      n: reacts.length,
    },
    matched,
    lessons: lessons.slice(0, 5),
  }
}
