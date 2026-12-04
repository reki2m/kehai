import { describe, expect, it } from 'vitest'
import { fromBrokerTick, resolveBrokerBoard, syntheticBoard } from './brokerBoard'

/** Fixed unix in GMO principal window (UTC 00:00–18:00). */
const PRINCIPAL_MS = Date.UTC(2026, 5, 10, 6, 0, 0)

describe('brokerBoard', () => {
  it('synthesizes 0.2p for USDJPY only', () => {
    const q = syntheticBoard(150, 0.01, PRINCIPAL_MS, 'USDJPY')
    expect(q.spreadPips).toBe(0.2)
    expect(q.source).toBe('synthetic')
    expect(q.ask - q.bid).toBeCloseTo(0.002, 8)
  })

  it('uses GMO EURJPY/AUDJPY principal spreads, not 0.2', () => {
    expect(syntheticBoard(160, 0.01, PRINCIPAL_MS, 'EURJPY').spreadPips).toBe(
      0.4,
    )
    expect(syntheticBoard(100, 0.01, PRINCIPAL_MS, 'AUDJPY').spreadPips).toBe(
      0.5,
    )
    expect(syntheticBoard(1.1, 0.0001, PRINCIPAL_MS, 'EURUSD').spreadPips).toBe(
      0.3,
    )
  })

  it('shows GMO 0.2 even when the feed is 0.7p wide', () => {
    const q = resolveBrokerBoard({
      mid: 150,
      pip: 0.01,
      broker: { bid: 149.9965, ask: 150.0035 },
      pairId: 'USDJPY',
    })
    expect(q.source).toBe('synthetic')
    expect(q.spreadPips).toBe(0.2)
    expect(q.mid).toBeCloseTo(150, 5)
    expect(q.ask - q.bid).toBeCloseTo(0.002, 8)
  })

  it('keeps a near feed mid and still draws the GMO width', () => {
    const q = resolveBrokerBoard({
      mid: 150,
      pip: 0.01,
      broker: { bid: 149.999, ask: 150.001 },
      pairId: 'USDJPY',
    })
    expect(q.spreadPips).toBeCloseTo(0.2, 5)
    expect(q.mid).toBeCloseTo(150, 5)
  })

  it('keeps desk 0.2 even in off-hours timestamps', () => {
    const off = Date.UTC(2026, 5, 10, 20, 0, 0)
    expect(syntheticBoard(150, 0.01, off, 'USDJPY').spreadPips).toBe(0.2)
  })

  it('falls back when broker tick inverted', () => {
    expect(fromBrokerTick({ bid: 150.1, ask: 150 }, 0.01)).toBeNull()
    const q = resolveBrokerBoard({
      mid: 150,
      pip: 0.01,
      broker: { bid: 150.1, ask: 150 },
      pairId: 'USDJPY',
    })
    expect(q.source).toBe('synthetic')
    expect(q.spreadPips).toBe(0.2)
  })
})
