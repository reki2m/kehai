/**
 * Live desk guards: calendar blackout, live spread, shock freeze.
 */

import type { CalendarEvent } from './newsFeed'
import { newsBlackout } from './filters'
import { resolveBrokerBoard } from './brokerBoard'
import type { PairId } from './pairs'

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
 * Legacy live-BBO thresholds (unused for entry — desk uses GMO pair spreads).
 * Kept so older notes/tests stay meaningful if re-enabled.
 */
export const LIVE_SPREAD_HARD_BLOCK_PIPS = 1.5

export function spreadWarnsEntry(_spreadPips: number | null): boolean {
  return false
}

export function spreadBlocksEntry(_spreadPips: number | null): boolean {
  return false
}

/**
 * Desk bid/ask. Free BBO args ignored — use resolveBrokerBoard + broker tick
 * when a real board feed is available.
 */
export function displayBidAsk(
  mid: number,
  pip: number,
  _liveBid?: number | null,
  _liveAsk?: number | null,
  pairId?: PairId,
): { bid: number; ask: number; spreadPips: number; fromLive: boolean } {
  const q = resolveBrokerBoard({ mid, pip, pairId })
  return {
    bid: q.bid,
    ask: q.ask,
    spreadPips: q.spreadPips,
    fromLive: q.source === 'broker',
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
