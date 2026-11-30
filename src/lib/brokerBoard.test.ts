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

  it('prefers valid broker tick', () => {
    const q = resolveBrokerBoard({
      mid: 150,
      pip: 0.01,
      broker: { bid: 149.99, ask: 150.01 },
      pairId: 'USDJPY',
    })
    expect(q.source).toBe('broker')
    expect(q.spreadPips).toBe(2)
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
