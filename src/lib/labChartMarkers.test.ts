import { describe, expect, it } from 'vitest'
import { LAB_DONCHIAN_SPEC } from './labDonchian'
import { labChartMarkers } from './labChartMarkers'
import type { Candle } from './marketData'

function synth(n: number): Candle[] {
  const out: Candle[] = []
  let px = 160
  const t0 = 1_700_000_000
  for (let i = 0; i < n; i++) {
    // Slow grind then a break above channel → SELL fade signal late in series.
    if (i > n - 5) px += 0.08
    else px += (i % 7 === 0 ? 0.01 : -0.005)
    const o = px
    const c = px + (i % 2 === 0 ? 0.01 : -0.01)
    out.push({
      time: t0 + i * 60,
      open: o,
      high: Math.max(o, c) + 0.02,
      low: Math.min(o, c) - 0.02,
      close: c,
      volume: 0,
    })
  }
  return out
}

describe('labChartMarkers', () => {
  it('tags markers as lab track (not Peak honmei)', () => {
    const candles = synth(LAB_DONCHIAN_SPEC.n + 80)
    const marks = labChartMarkers(candles, {
      ...LAB_DONCHIAN_SPEC,
      atrMin: 0.1,
      cool: 5,
      excludeUtcHours: [],
    })
    expect(marks.length).toBeGreaterThan(0)
    expect(marks.every((m) => m.track === 'lab')).toBe(true)
    expect(marks.every((m) => m.side === 'BUY' || m.side === 'SELL')).toBe(true)
  })
})
