/**
 * Shared entry gate — board WAIT reason + canMarkEntry stay in sync.
 */

import type { SimpleSignal } from './simpleSignal'
import { LIVE_SPREAD_HARD_BLOCK_PIPS } from './deskGuards'

export interface EntryGateInput {
  inPosition: boolean
  dailyHalted: boolean
  dayNet: number
  paused: boolean
  pauseReason: string | null
  shockFrozen: boolean
  newsBlockLabel: string | null
  spreadWide: boolean
  liveSpread: number | null
  /** Optional extra hard blocks (slip / freshness). */
  extraBlock?: string | null
  hasEntryOffer: boolean
  /** JST fills today (closed + open). */
  todayTrades?: number
  /** 0 / omit = no fixed day count (brain may set a defend soft cap). */
  maxTradesPerDay?: number
}

export interface EntryGate {
  blockReason: string | null
  canMarkEntry: boolean
}

export function computeEntryGate(input: EntryGateInput): EntryGate {
  const maxDay = input.maxTradesPerDay
  const usedDay = input.todayTrades ?? 0
  const dayQuotaFull =
    maxDay != null && maxDay > 0 && usedDay >= maxDay

  let blockReason: string | null = null
  if (input.inPosition) blockReason = '建玉中'
  else if (input.dailyHalted)
    blockReason = `日次ロス上限（本日${input.dayNet}p）`
  else if (dayQuotaFull)
    blockReason = `本日上限 ${usedDay}/${maxDay}本（学習守勢）`
  else if (input.paused)
    blockReason = input.pauseReason ?? '学習休場中'
  else if (input.extraBlock) blockReason = input.extraBlock
  else if (input.shockFrozen) blockReason = '急変凍結中'
  else if (input.newsBlockLabel)
    blockReason = `ニュース回避（${input.newsBlockLabel}）`
  else if (input.spreadWide)
    blockReason = `スプレッド拡大 ${input.liveSpread?.toFixed(2) ?? '?'}p > ${LIVE_SPREAD_HARD_BLOCK_PIPS}p`

  const canMarkEntry =
    !input.inPosition &&
    !input.dailyHalted &&
    !dayQuotaFull &&
    !input.paused &&
    !input.extraBlock &&
    !input.shockFrozen &&
    !input.newsBlockLabel &&
    !input.spreadWide &&
    input.hasEntryOffer

  return { blockReason, canMarkEntry }
}

/** Overlay desk gates onto Peak raw signal for the board. */
export function deriveBoardSignal(
  raw: SimpleSignal,
  gate: EntryGateInput,
): SimpleSignal {
  if (gate.inPosition) {
    return {
      ...raw,
      action: 'WAIT',
      label: 'WAIT',
      reason: '建玉中 · 新規サイン無視',
    }
  }
  if (gate.paused) {
    return {
      ...raw,
      action: 'WAIT',
      label: 'WAIT',
      reason: gate.pauseReason ?? '自立トレーダー休場中',
    }
  }
  if (gate.dailyHalted) {
    return {
      ...raw,
      action: 'WAIT',
      label: 'WAIT',
      reason: `日次ロス上限 · 本日${gate.dayNet}p · 新規停止`,
    }
  }
  const maxDay = gate.maxTradesPerDay
  const usedDay = gate.todayTrades ?? 0
  if (maxDay != null && maxDay > 0 && usedDay >= maxDay) {
    return {
      ...raw,
      action: 'WAIT',
      label: 'WAIT',
      reason: `本日${usedDay}/${maxDay}本消化 · 学習守勢`,
    }
  }
  if (gate.extraBlock) {
    return {
      ...raw,
      action: 'WAIT',
      label: 'WAIT',
      reason: gate.extraBlock,
    }
  }
  if (gate.shockFrozen) {
    return {
      ...raw,
      action: 'WAIT',
      label: 'WAIT',
      reason: '急変凍結 · 新規見送り',
    }
  }
  if (gate.newsBlockLabel) {
    return {
      ...raw,
      action: 'WAIT',
      label: 'WAIT',
      reason: `ニュース回避（${gate.newsBlockLabel}）`,
    }
  }
  if (gate.spreadWide) {
    return {
      ...raw,
      action: 'WAIT',
      label: 'WAIT',
      reason: `スプレッド拡大 ${gate.liveSpread?.toFixed(2) ?? '?'}p`,
    }
  }
  return raw
}
