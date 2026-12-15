import { describe, expect, it } from 'vitest'
import {
  USDJPY_FULL_SPAN_PRIOR,
  assertFullSpanPriorIntegrity,
  fullSpanSeasonalTighten,
  fullSpanSeedLessons,
  fullSpanSuggestsDefend,
  fullSpanSummaryLine,
} from './labFullSpanPrior'

describe('labFullSpanPrior', () => {
  it('covers 2020–26 lock audit with yearly rows', () => {
    expect(USDJPY_FULL_SPAN_PRIOR.from).toBe('2020-01')
    expect(USDJPY_FULL_SPAN_PRIOR.to).toMatch(/^2026-/)
    expect(USDJPY_FULL_SPAN_PRIOR.yearly).toHaveLength(7)
    expect(USDJPY_FULL_SPAN_PRIOR.summary.totalTrades).toBeGreaterThan(5000)
    expect(USDJPY_FULL_SPAN_PRIOR.holdoutLike2025_2026.meanMonthNet).toBeGreaterThan(
      USDJPY_FULL_SPAN_PRIOR.trainLike2020_2024.meanMonthNet,
    )
  })

  it('flags August as seasonal tighten and seeds lessons', () => {
    expect(fullSpanSeasonalTighten(8)).toBe(true)
    expect(fullSpanSeedLessons(1)[0]).toContain('2020-26')
    expect(fullSpanSummaryLine()).toContain('月次平均')
  })

  it('defends on weak-month fingerprints', () => {
    expect(
      fullSpanSuggestsDefend({ monthNet: -60, winPct: 40, n: 20 }),
    ).toBe(true)
    expect(
      fullSpanSuggestsDefend({ monthNet: 80, winPct: 60, n: 20 }),
    ).toBe(false)
  })

  it('passes prior integrity for soft learn wiring', () => {
    expect(assertFullSpanPriorIntegrity()).toEqual({ ok: true, reason: 'ok' })
  })
})
