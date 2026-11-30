import { describe, expect, it } from 'vitest'
import { computeEntryGate, deriveBoardSignal } from './entryGate'
import type { SimpleSignal } from './simpleSignal'

const raw = {
  action: 'BUY',
  label: 'BUY',
  reason: 'ok',
} as SimpleSignal

const base = {
  inPosition: false,
  dailyHalted: false,
  dayNet: 0,
  paused: false,
  pauseReason: null as string | null,
  shockFrozen: false,
  newsBlockLabel: null as string | null,
  spreadWide: false,
  liveSpread: 0.2,
  hasEntryOffer: true,
}

describe('computeEntryGate', () => {
  it('allows entry when clear', () => {
    const g = computeEntryGate(base)
    expect(g.canMarkEntry).toBe(true)
    expect(g.blockReason).toBeNull()
  })

  it('blocks daily halt and matches board reason', () => {
    const input = { ...base, dailyHalted: true, dayNet: -36 }
    const g = computeEntryGate(input)
    expect(g.canMarkEntry).toBe(false)
    expect(g.blockReason).toContain('日次ロス上限')
    const board = deriveBoardSignal(raw, input)
    expect(board.action).toBe('WAIT')
    expect(board.reason).toContain('日次ロス上限')
  })

  it('blocks spread and news consistently', () => {
    const spread = computeEntryGate({
      ...base,
      spreadWide: true,
      liveSpread: 1.8,
    })
    expect(spread.canMarkEntry).toBe(false)
    expect(deriveBoardSignal(raw, { ...base, spreadWide: true, liveSpread: 1.8 }).action).toBe(
      'WAIT',
    )

    const news = computeEntryGate({
      ...base,
      newsBlockLabel: '米CPI',
    })
    expect(news.blockReason).toContain('米CPI')
  })

  it('requires offer even when gates clear', () => {
    expect(computeEntryGate({ ...base, hasEntryOffer: false }).canMarkEntry).toBe(
      false,
    )
  })

  it('blocks when brain soft day quota is full', () => {
    const input = { ...base, todayTrades: 2, maxTradesPerDay: 2 }
    const g = computeEntryGate(input)
    expect(g.canMarkEntry).toBe(false)
    expect(g.blockReason).toContain('本日上限')
    expect(deriveBoardSignal(raw, input).action).toBe('WAIT')
  })

  it('allows unlimited day count when maxTradesPerDay is 0', () => {
    const g = computeEntryGate({
      ...base,
      todayTrades: 9,
      maxTradesPerDay: 0,
    })
    expect(g.canMarkEntry).toBe(true)
    expect(g.blockReason).toBeNull()
  })
})

