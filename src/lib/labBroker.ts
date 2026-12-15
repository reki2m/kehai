/**
 * Lab ↔ GMO via server proxy only.
 * - API keys never in the browser (env on /api/gmo-*)
 * - One-click order requires explicit user confirm
 * - Auto-order is hard-off (no code path enables it)
 */

import type { DonchianSide } from './labDonchian'
import type { BrokerTick } from './brokerBoard'

/** Permanent kill-switch — do not flip in product code. */
export const LAB_AUTO_ORDER = false as const

export type LabOrderType = 'MARKET'

export interface LabBrokerOrderTicket {
  pairId: 'USDJPY'
  side: DonchianSide
  /** Units (GMO-style size). Default 1000 = 0.1 lot-ish for FX. */
  size: number
  orderType: LabOrderType
  refPrice: number
  stop: number
  target: number
  signalTime: number
  /** Must be true after the confirm dialog — server rejects otherwise. */
  confirmedByUser: boolean
  /** Always false; server rejects true. */
  auto: typeof LAB_AUTO_ORDER
  clientOrderId: string
}

export interface LabBrokerBoard {
  bid: number
  ask: number
  mid: number
  spreadPips: number
  at: number
  source: 'proxy' | 'unavailable'
  message?: string
}

export type LabBrokerOrderResult =
  | {
      ok: true
      brokerOrderId: string
      fillPrice: number | null
      message: string
    }
  | { ok: false; reason: string; status?: number }

function boardUrl(): string {
  const custom =
    typeof import.meta !== 'undefined'
      ? (import.meta.env.VITE_GMO_BOARD_URL as string | undefined)
      : undefined
  if (custom?.trim()) return custom.replace(/\/$/, '')
  return '/api/gmo-board'
}

function orderUrl(): string {
  const custom =
    typeof import.meta !== 'undefined'
      ? (import.meta.env.VITE_GMO_ORDER_URL as string | undefined)
      : undefined
  if (custom?.trim()) return custom.replace(/\/$/, '')
  return '/api/gmo-order'
}

export function buildLabOrderTicket(input: {
  side: DonchianSide
  refPrice: number
  stop: number
  target: number
  signalTime: number
  size?: number
}): Omit<LabBrokerOrderTicket, 'confirmedByUser'> {
  return {
    pairId: 'USDJPY',
    side: input.side,
    size: input.size ?? 1000,
    orderType: 'MARKET',
    refPrice: input.refPrice,
    stop: input.stop,
    target: input.target,
    signalTime: input.signalTime,
    auto: LAB_AUTO_ORDER,
    clientOrderId: `lab-${input.signalTime}-${input.side}`,
  }
}

/** Fetch GMO board via proxy — never with browser API keys. */
export async function fetchLabGmoBoard(
  pairId: 'USDJPY' = 'USDJPY',
): Promise<LabBrokerBoard> {
  try {
    const res = await fetch(
      `${boardUrl()}?pair=${encodeURIComponent(pairId)}`,
    )
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: string
      } | null
      return {
        bid: 0,
        ask: 0,
        mid: 0,
        spreadPips: 0,
        at: Date.now(),
        source: 'unavailable',
        message: body?.error ?? `気配取得失敗 (${res.status})`,
      }
    }
    const j = (await res.json()) as Partial<BrokerTick> & {
      spreadPips?: number
      message?: string
    }
    if (j.bid == null || j.ask == null) {
      return {
        bid: 0,
        ask: 0,
        mid: 0,
        spreadPips: 0,
        at: Date.now(),
        source: 'unavailable',
        message: '気配データが空です',
      }
    }
    const bid = Number(j.bid)
    const ask = Number(j.ask)
    const mid = (bid + ask) / 2
    const spreadPips =
      j.spreadPips != null
        ? Number(j.spreadPips)
        : Math.round(((ask - bid) / 0.01) * 100) / 100
    return {
      bid,
      ask,
      mid,
      spreadPips,
      at: j.at != null ? Number(j.at) : Date.now(),
      source: 'proxy',
      message: j.message,
    }
  } catch (e) {
    return {
      bid: 0,
      ask: 0,
      mid: 0,
      spreadPips: 0,
      at: Date.now(),
      source: 'unavailable',
      message: e instanceof Error ? e.message : 'ネットワークエラー',
    }
  }
}

/**
 * Place order only after UI confirm set confirmedByUser=true.
 * Rejects locally if auto is true or confirm missing.
 */
export async function placeLabGmoOrder(
  ticket: LabBrokerOrderTicket,
): Promise<LabBrokerOrderResult> {
  if (LAB_AUTO_ORDER) {
    return { ok: false, reason: '自動発注はオフ固定です' }
  }
  if (ticket.auto) {
    return { ok: false, reason: '自動発注フラグは拒否されます' }
  }
  if (!ticket.confirmedByUser) {
    return { ok: false, reason: '確認なしでは発注できません' }
  }
  try {
    const res = await fetch(orderUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ticket),
    })
    const body = (await res.json().catch(() => null)) as {
      error?: string
      brokerOrderId?: string
      fillPrice?: number | null
      message?: string
    } | null
    if (!res.ok) {
      return {
        ok: false,
        reason: body?.error ?? `発注失敗 (${res.status})`,
        status: res.status,
      }
    }
    return {
      ok: true,
      brokerOrderId: body?.brokerOrderId ?? ticket.clientOrderId,
      fillPrice: body?.fillPrice ?? null,
      message: body?.message ?? '発注を受け付けました',
    }
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : 'ネットワークエラー',
    }
  }
}

export function formatOrderConfirmSummary(
  t: Omit<LabBrokerOrderTicket, 'confirmedByUser'>,
): string {
  return [
    `${t.side === 'BUY' ? '買い' : '売り'} 成行 ${t.size}`,
    `参考 ${t.refPrice.toFixed(3)}`,
    `損切 ${t.stop.toFixed(3)}`,
    `利確 ${t.target.toFixed(3)}`,
    '自動発注オフ · この内容で発注しますか？',
  ].join('\n')
}
