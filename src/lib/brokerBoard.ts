/**
 * Desk board quotes: synthetic GMO 0.2p today, real broker board when wired.
 * Free BBO (biquote) is never treated as the broker board.
 */
import { BROKER_SPREAD_PIPS } from './filters'
import type { PairId } from './pairs'

export type BoardSource = 'synthetic' | 'broker'

export interface BrokerBoardQuote {
  bid: number
  ask: number
  mid: number
  spreadPips: number
  source: BoardSource
  /** unix ms */
  at: number
  pairId?: PairId
}

export interface BrokerTick {
  bid: number
  ask: number
  /** unix ms */
  at?: number
}

/** Mid ± half of fixed broker spread (GMO想定 0.2p). */
export function syntheticBoard(
  mid: number,
  pip: number,
  at = Date.now(),
): BrokerBoardQuote {
  const half = (BROKER_SPREAD_PIPS * pip) / 2
  return {
    bid: mid - half,
    ask: mid + half,
    mid,
    spreadPips: BROKER_SPREAD_PIPS,
    source: 'synthetic',
    at,
  }
}

export function fromBrokerTick(
  tick: BrokerTick,
  pip: number,
  pairId?: PairId,
): BrokerBoardQuote | null {
  const { bid, ask } = tick
  if (
    !(pip > 0) ||
    !Number.isFinite(bid) ||
    !Number.isFinite(ask) ||
    !(ask > bid)
  ) {
    return null
  }
  const mid = (bid + ask) / 2
  const spreadPips = Math.round(((ask - bid) / pip) * 100) / 100
  return {
    bid,
    ask,
    mid,
    spreadPips,
    source: 'broker',
    at: tick.at ?? Date.now(),
    pairId,
  }
}

/**
 * Prefer live broker tick when present; otherwise synthetic 0.2p around mid.
 */
export function resolveBrokerBoard(opts: {
  mid: number
  pip: number
  broker?: BrokerTick | null
  pairId?: PairId
}): BrokerBoardQuote {
  if (opts.broker) {
    const q = fromBrokerTick(opts.broker, opts.pip, opts.pairId)
    if (q) return q
  }
  return syntheticBoard(opts.mid, opts.pip)
}

/**
 * Optional proxy for real GMO (etc.) board.
 * Host a small server that returns `{ bid, ask, at? }` — never put API secrets in the browser.
 */
export async function fetchBrokerBoardProxy(
  pairId: PairId,
): Promise<BrokerTick | null> {
  const base =
    typeof import.meta !== 'undefined'
      ? (import.meta.env.VITE_BROKER_BOARD_URL as string | undefined)
      : undefined
  if (!base) return null
  try {
    const url = `${base.replace(/\/$/, '')}?pair=${encodeURIComponent(pairId)}`
    const res = await fetch(url)
    if (!res.ok) return null
    const j = (await res.json()) as Partial<BrokerTick>
    if (j.bid == null || j.ask == null) return null
    return {
      bid: Number(j.bid),
      ask: Number(j.ask),
      at: j.at != null ? Number(j.at) : Date.now(),
    }
  } catch {
    return null
  }
}
