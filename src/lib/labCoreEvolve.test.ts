import { describe, expect, it } from 'vitest'
import { LAB_DONCHIAN_SPEC } from './labDonchian'
import {
  CORE_BANDS,
  applyCoreDelta,
  baselineCoreDelta,
  evolveLabCore,
  proposeLabCore,
} from './labCoreEvolve'
import type { LedgerTrade } from './shadowLedger'

describe('labCoreEvolve', () => {
  it('keeps proposals inside bands and only adopts audited cores', () => {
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
    const proposed = proposeLabCore({ journal: [], shadow, nowMs: now })
    expect(proposed.candidate.n).toBeGreaterThanOrEqual(CORE_BANDS.n.min)
    expect(proposed.candidate.n).toBeLessThanOrEqual(CORE_BANDS.n.max)

    const r = evolveLabCore({ journal: [], shadow, nowMs: now })
    // Final core must be allowlisted (adopted candidate or reverted lock).
    expect(r.audited).toBe(true)
    expect(r.spec.sl).toBeGreaterThanOrEqual(CORE_BANDS.sl.min)
    expect(r.spec.tp).toBeLessThanOrEqual(CORE_BANDS.tp.max)
    expect(
      r.reasons.some(
        (x) => x.includes('holdout') || x.includes('監査') || x.includes('ロック'),
      ),
    ).toBe(true)
  })

  it('baseline apply is identity on lock', () => {
    const d = baselineCoreDelta()
    const s = applyCoreDelta(LAB_DONCHIAN_SPEC, d)
    expect(s.n).toBe(LAB_DONCHIAN_SPEC.n)
    expect(s.sl).toBe(LAB_DONCHIAN_SPEC.sl)
    expect(s.tp).toBe(LAB_DONCHIAN_SPEC.tp)
  })

  it('cites 2020-26 when seasonal or weak-span fingerprints fire', () => {
    // August JST (UTC morning still Aug 1 in Tokyo for this stamp)
    const now = Date.UTC(2026, 7, 1, 1, 0, 0)
    const shadow: LedgerTrade[] = Array.from({ length: 12 }, (_, i) => ({
      id: `s${i}`,
      source: 'lab-donchian' as const,
      pairId: 'USDJPY',
      side: 'BUY' as const,
      entryTime: Math.floor(now / 1000) - 7200 + i * 60,
      exitTime: Math.floor(now / 1000) - 7100 + i * 60,
      netPips: -1,
      reason: 'SL',
    }))
    const proposed = proposeLabCore({ journal: [], shadow, nowMs: now })
    expect(
      proposed.reasons.some(
        (r) => r.includes('2020-26') || r.includes('季節'),
      ),
    ).toBe(true)
  })
})
