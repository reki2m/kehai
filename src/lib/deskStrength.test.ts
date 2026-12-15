import { describe, expect, it } from 'vitest'
import {
  accumulateCurrencyScores,
  scorePairMomentum,
} from './deskStrength'

describe('deskStrength', () => {
  it('scores ATR-normalized momentum', () => {
    expect(scorePairMomentum(10, 20, 10)).toBe(2)
    expect(scorePairMomentum(-10, -20, 10)).toBe(-2)
  })

  it('ranks currencies from pair moves (strong USDJPY lifts USD, sinks JPY)', () => {
    const ccy = accumulateCurrencyScores([
      { pairId: 'USDJPY', score: 2 },
      { pairId: 'EURUSD', score: -1 },
      { pairId: 'EURJPY', score: 0.5 },
      { pairId: 'AUDJPY', score: 0.2 },
      { pairId: 'GBPJPY', score: 0.1 },
    ])
    expect(ccy[0]?.ccy).toBe('USD')
    expect(ccy[ccy.length - 1]?.ccy).toBe('JPY')
    expect(ccy.find((c) => c.ccy === 'USD')!.score).toBeGreaterThan(
      ccy.find((c) => c.ccy === 'JPY')!.score,
    )
  })
})
