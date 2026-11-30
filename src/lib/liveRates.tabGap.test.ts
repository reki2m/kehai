import { describe, expect, it } from 'vitest'
import type { Candle } from './marketData'
import { applyLiveTick, mergeRemoteCandles } from './liveRates'

function bar(time: number, close: number): Candle {
  return {
    time,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }
}

describe('tab-away minute gaps', () => {
  it('applyLiveTick fills skipped 1m buckets instead of jumping', () => {
    const t0 = 1_700_000_000 - (1_700_000_000 % 60)
    const candles = [bar(t0, 150), bar(t0 + 60, 150.1)]
    // Pretend 4 minutes passed without ticks applied
    const now = t0 + 60 + 4 * 60 + 10
    const realNow = Date.now
    Date.now = () => now * 1000
    try {
      const out = applyLiveTick(candles, 150.5, '1m')
      const times = out.map((c) => c.time)
      expect(times).toContain(t0 + 120)
      expect(times).toContain(t0 + 180)
      expect(times).toContain(t0 + 240)
      expect(times[times.length - 1]).toBe(t0 + 300)
      expect(out[out.length - 1]!.close).toBe(150.5)
    } finally {
      Date.now = realNow
    }
  })

  it('mergeRemoteCandles bridges local tip to now when remote is thin', () => {
    const t0 = 1_700_000_060 - (1_700_000_060 % 60)
    const local = [bar(t0, 151), bar(t0 + 60, 151.2)]
    const remote = [bar(t0, 151)]
    const now = t0 + 60 + 3 * 60 + 5
    const realNow = Date.now
    Date.now = () => now * 1000
    try {
      const out = mergeRemoteCandles(remote, local, '1m', 151.4)
      const closed = out.filter((c) => c.time < t0 + 240)
      expect(closed.some((c) => c.time === t0 + 120)).toBe(true)
      expect(closed.some((c) => c.time === t0 + 180)).toBe(true)
      expect(out[out.length - 1]!.time).toBe(t0 + 240)
    } finally {
      Date.now = realNow
    }
  })
})
