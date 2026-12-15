import { describe, expect, it } from 'vitest'
import { LAB_DONCHIAN_SPEC } from './labDonchian'
import {
  CORE_BANDS,
  applyCoreDelta,
  baselineCoreDelta,
  evolveLabCore,
} from './labCoreEvolve'
import type { LedgerTrade } from './shadowLedger'

describe('labCoreEvolve', () => {
  it('keeps result inside bands', () => {
    const now = Date.UTC(2026, 11, 15, 6, 0, 0)
    const shadow: LedgerTrade[] = Array.from({ length: 20 }, (_, i) => ({
      id: `t${i}`,
      source: 'lab-donchian' as const,
      pairId: 'USDJPY',
      side: 'BUY' as const,
      entryTime: Math.floor(now / 1000) - 3600 + i * 60,
      exitTime: Math.floor(now / 1000) - 3500 + i * 60,
      netPips: -8,
      reason: 'SL',
    }))
    const r = evolveLabCore({ journal: [], shadow, nowMs: now })
    expect(r.spec.n).toBeGreaterThanOrEqual(CORE_BANDS.n.min)
    expect(r.spec.n).toBeLessThanOrEqual(CORE_BANDS.n.max)
    expect(r.spec.sl).toBeGreaterThanOrEqual(CORE_BANDS.sl.min)
    expect(r.spec.tp).toBeLessThanOrEqual(CORE_BANDS.tp.max)
  })

  it('baseline apply is identity on lock', () => {
    const d = baselineCoreDelta()
    const s = applyCoreDelta(LAB_DONCHIAN_SPEC, d)
    expect(s.n).toBe(LAB_DONCHIAN_SPEC.n)
    expect(s.sl).toBe(LAB_DONCHIAN_SPEC.sl)
    expect(s.tp).toBe(LAB_DONCHIAN_SPEC.tp)
  })
})
