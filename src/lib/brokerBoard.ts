/**
 * Desk board quotes: live BBO when available, else synthetic GMO spread by pair.
 * 0.2p synthetic is USDJPY principal hours only — never applied to every pair.
 */
import { deskBoardSpreadPips } from './filters'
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

/** Mid ± half of GMO 既定 (principal) spread — desk Bid/Ask never use off-hours widen. */
export function syntheticBoard(
  mid: number,
  pip: number,
  at = Date.now(),
  pairId: PairId = 'USDJPY',
): BrokerBoardQuote {
  const spreadPips = deskBoardSpreadPips(pairId)
  const half = (spreadPips * pip) / 2
  return {
    bid: mid - half,
    ask: mid + half,
    mid,
    spreadPips,
    source: 'synthetic',
    at,
    pairId,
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
 * Desk board price can follow a feed mid, but the shown width is always the
 * GMO principal spread. A 0.7p USDJPY feed is not the desk spread.
 */
export function resolveBrokerBoard(opts: {
  mid: number
  pip: number
  broker?: BrokerTick | null
  pairId?: PairId
}): BrokerBoardQuote {
  const pairId = opts.pairId ?? 'USDJPY'
  let mid = opts.mid
  let at = Date.now()
  if (opts.broker) {
    const q = fromBrokerTick(opts.broker, opts.pip, pairId)
    if (q) {
      mid = q.mid
      at = q.at
    }
  }
  return syntheticBoard(mid, opts.pip, at, pairId)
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
