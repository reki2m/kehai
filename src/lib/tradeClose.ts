/**
 * Manual / auto close PnL resolution (pure) — App only persists.
 */

import {
  entrySlipPips,
  fillPnlPips,
  parsePriceInput,
} from './deskGuards'
import { SIMPLE } from './simpleSignal'
import type { ExitKind, OpenTrade, TradeSide } from './sessionStats'

export interface ResolveCloseInput {
  open: OpenTrade
  kind: 'TP' | 'SL' | 'OTHER'
  slipInput: string
  actualEntryInput: string
  actualExitInput: string
  otherPnl: string
  pip: number
  maxLossPips?: number
}

export interface ResolveCloseResult {
  ok: true
  exit: ExitKind
  pnlPips: number
  slipPips: number
  actualEntry?: number
  actualExit?: number
  /** Updated slip field for UI persistence. */
  slipInputNext?: string
}

export type ResolveCloseOutcome =
  | ResolveCloseResult
  | { ok: false; reason: 'no_pnl' }

export function resolveManualClose(
  input: ResolveCloseInput,
): ResolveCloseOutcome {
  const o = input.open
  const maxLoss = input.maxLossPips ?? SIMPLE.maxLossPips
  const openSl = Math.min(o.slPips ?? SIMPLE.slPips, maxLoss)
  const openTp = o.tpPips ?? SIMPLE.tpPips
  const actualEntry = parsePriceInput(input.actualEntryInput)
  const actualExit = parsePriceInput(input.actualExitInput)
  const hasEntry = actualEntry != null
  const hasExit = actualExit != null

  let slip = Math.max(0, Number(input.slipInput) || 0)
  let slipInputNext: string | undefined
  if (hasEntry) {
    slip = entrySlipPips(
      o.side as TradeSide,
      o.expectedEntry,
      actualEntry,
      input.pip,
    )
    slipInputNext = String(slip)
  }

  let exit: ExitKind = input.kind
  const otherRaw = input.otherPnl.trim()
  let pnl =
    input.kind === 'TP'
      ? openTp
      : input.kind === 'SL'
        ? -openSl
        : otherRaw === ''
          ? NaN
          : Number(otherRaw)

  if (input.kind === 'OTHER' && hasEntry && hasExit) {
    pnl = fillPnlPips(
      o.side as TradeSide,
      actualEntry,
      actualExit,
      input.pip,
    )
  } else if (input.kind === 'OTHER' && !Number.isFinite(pnl)) {
    return { ok: false, reason: 'no_pnl' }
  }

  if (input.kind === 'OTHER' && pnl <= -openSl) {
    exit = 'SL'
    pnl = -openSl
  } else if (input.kind === 'OTHER' && pnl >= openTp) {
    exit = 'TP'
    pnl = openTp
  }

  if (!(hasEntry && hasExit && input.kind === 'OTHER')) {
    if (exit === 'TP') pnl = Math.max(0, pnl - slip)
    if (exit === 'SL') pnl = Math.max(-maxLoss - slip, pnl - slip)
  }

  return {
    ok: true,
    exit,
    pnlPips: Math.round(pnl * 10) / 10,
    slipPips: slip,
    actualEntry: hasEntry ? actualEntry : undefined,
    actualExit: hasExit ? actualExit : undefined,
    slipInputNext,
  }
}
