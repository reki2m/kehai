import { describe, expect, it } from 'vitest'
import type { Candle } from './marketData'
import { preserveLiveTip } from './liveRates'

function bar(
  time: number,
  open: number,
  high: number,
  low: number,
  close: number,
): Candle {
  return { time, open, high, low, close, volume: 1 }
}

describe('preserveLiveTip', () => {
  it('does not merge a USDJPY tip onto EURUSD bars', () => {
    const prev = [bar(100, 159.7, 159.8, 159.6, 159.75)]
    const next = [
      bar(90, 1.08, 1.081, 1.079, 1.08),
      bar(100, 1.08, 1.082, 1.079, 1.081),
    ]
    const out = preserveLiveTip(prev, next, 159.75)
    const tip = out[out.length - 1]!
    expect(tip.close).toBeCloseTo(1.081, 5)
    expect(tip.high).toBeLessThan(2)
    expect(tip.low).toBeGreaterThan(1)
  })

  it('keeps a same-pair live tip on the forming bar', () => {
    const prev = [bar(100, 159.7, 159.8, 159.6, 159.75)]
    const next = [bar(100, 159.7, 159.8, 159.6, 159.74)]
    const out = preserveLiveTip(prev, next, 159.76)
    const tip = out[out.length - 1]!
    expect(tip.close).toBeCloseTo(159.76, 5)
    expect(tip.high).toBeGreaterThanOrEqual(159.76)
  })
})
