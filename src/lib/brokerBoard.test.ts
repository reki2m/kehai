import { describe, expect, it } from 'vitest'
import { fromBrokerTick, resolveBrokerBoard, syntheticBoard } from './brokerBoard'

describe('brokerBoard', () => {
  it('synthesizes 0.2p around mid', () => {
    const q = syntheticBoard(150, 0.01)
    expect(q.spreadPips).toBe(0.2)
    expect(q.source).toBe('synthetic')
    expect(q.ask - q.bid).toBeCloseTo(0.002, 8)
  })

  it('prefers valid broker tick', () => {
    const q = resolveBrokerBoard({
      mid: 150,
      pip: 0.01,
      broker: { bid: 149.99, ask: 150.01 },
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
    })
    expect(q.source).toBe('synthetic')
    expect(q.spreadPips).toBe(0.2)
  })
})
