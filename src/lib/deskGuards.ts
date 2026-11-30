/**
 * Live desk guards: calendar blackout, live spread, shock freeze.
 */

import type { CalendarEvent } from './newsFeed'
import { newsBlackout, MAX_ENTRY_SPREAD_PIPS, BROKER_SPREAD_PIPS } from './filters'

/** Minutes around high-importance calendar events to block new entries. */
const CAL_PAD_MIN = 30

export function calendarBlackout(
  events: CalendarEvent[],
  nowMs: number = Date.now(),
): { label: string; until: number } | null {
  const pad = CAL_PAD_MIN * 60_000
  for (const e of events) {
    if (e.importance < 4) continue
    if (!['USD', 'JPY'].includes(e.country)) continue
    const start = e.time - pad
    const end = e.time + pad
    if (nowMs >= start && nowMs < end) {
      return { label: e.title, until: end }
    }
  }
  return null
}

/** Static HIGH_IMPACT_NEWS or live FF calendar. */
export function entryNewsBlock(
  events: CalendarEvent[],
  nowMs: number = Date.now(),
): string | null {
  const unix = Math.floor(nowMs / 1000)
  const staticHit = newsBlackout(unix)
  if (staticHit) return staticHit.label
  const cal = calendarBlackout(events, nowMs)
  return cal ? cal.label : null
}

export function liveSpreadPips(
  bid: number | null | undefined,
  ask: number | null | undefined,
  pip: number,
): number | null {
  if (
    bid == null ||
    ask == null ||
    !Number.isFinite(bid) ||
    !Number.isFinite(ask) ||
    !(pip > 0)
  ) {
    return null
  }
  return Math.round(((ask - bid) / pip) * 100) / 100
}

/**
 * Free BBO (biquote) is often wider than GMO 0.2p.
 * Soft warn at MAX_ENTRY_SPREAD_PIPS; hard-block only at news-like width.
 */
export const LIVE_SPREAD_HARD_BLOCK_PIPS = 1.5

export function spreadWarnsEntry(
  spreadPips: number | null,
  max = MAX_ENTRY_SPREAD_PIPS,
): boolean {
  if (spreadPips == null) return false
  return spreadPips > max
}

export function spreadBlocksEntry(
  spreadPips: number | null,
  hard = LIVE_SPREAD_HARD_BLOCK_PIPS,
): boolean {
  if (spreadPips == null) return false
  return spreadPips > hard
}

export function displayBidAsk(
  mid: number,
  pip: number,
  liveBid?: number | null,
  liveAsk?: number | null,
): { bid: number; ask: number; spreadPips: number; fromLive: boolean } {
  const live = liveSpreadPips(liveBid, liveAsk, pip)
  if (
    live != null &&
    live > 0 &&
    liveBid != null &&
    liveAsk != null &&
    liveAsk > liveBid &&
    Number.isFinite(liveBid) &&
    Number.isFinite(liveAsk)
  ) {
    return { bid: liveBid, ask: liveAsk, spreadPips: live, fromLive: true }
  }
  const half = (BROKER_SPREAD_PIPS * pip) / 2
  return {
    bid: mid - half,
    ask: mid + half,
    spreadPips: BROKER_SPREAD_PIPS,
    fromLive: false,
  }
}

/** Parse broker price fields — empty string must NOT become 0. */
export function parsePriceInput(raw: string): number | null {
  const t = raw.trim()
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Adverse entry slip in pips (positive = worse fill). */
export function entrySlipPips(
  side: 'BUY' | 'SELL',
  expected: number,
  actual: number,
  pip: number,
): number {
  const raw =
    side === 'BUY' ? (actual - expected) / pip : (expected - actual) / pip
  return Math.max(0, Math.round(raw * 10) / 10)
}

/** Realized pips from actual entry/exit prices. */
export function fillPnlPips(
  side: 'BUY' | 'SELL',
  entry: number,
  exit: number,
  pip: number,
): number {
  const raw =
    side === 'BUY' ? (exit - entry) / pip : (entry - exit) / pip
  return Math.round(raw * 10) / 10
}
