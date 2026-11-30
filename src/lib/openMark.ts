/**
 * Floating PnL and absolute TP/SL levels for an open trade.
 */

import type { TradeSide } from './sessionStats'
import { SIMPLE } from './simpleSignal'

export function floatingOpenPips(input: {
  side: TradeSide
  expectedEntry: number
  bid: number
  ask: number
  pip: number
}): number | null {
  const { side, expectedEntry, bid, ask, pip } = input
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || !(pip > 0)) return null
  const mark = side === 'BUY' ? bid : ask
  if (!Number.isFinite(mark)) return null
  const raw =
    side === 'BUY'
      ? (mark - expectedEntry) / pip
      : (expectedEntry - mark) / pip
  return Math.round(raw * 10) / 10
}

export interface OpenLevels {
  entry: number
  sl: number
  tp: number
  side: TradeSide
  beArmed: boolean
  slPips: number
  tpPips: number
}

export function computeOpenLevels(input: {
  side: TradeSide
  entry: number
  slPips: number
  tpPips: number
  pip: number
  beTriggerPips: number
  beLockPips: number
  openPips: number | null
  beArmed: boolean
  maxLossPips?: number
}): OpenLevels {
  const maxLoss = input.maxLossPips ?? SIMPLE.maxLossPips
  const slPips = Math.min(input.slPips, maxLoss)
  const tpPips = input.tpPips
  const long = input.side === 'BUY'
  const entry = input.entry
  const pip = input.pip
  const tp = long ? entry + tpPips * pip : entry - tpPips * pip
  let sl = long ? entry - slPips * pip : entry + slPips * pip
  const beArmed =
    input.beArmed ||
    (input.openPips != null && input.openPips >= input.beTriggerPips)
  if (beArmed) {
    const lock = entry + (long ? 1 : -1) * input.beLockPips * pip
    sl = long ? Math.max(sl, lock) : Math.min(sl, lock)
  }
  return {
    entry,
    sl,
    tp,
    side: input.side,
    beArmed,
    slPips,
    tpPips,
  }
}
