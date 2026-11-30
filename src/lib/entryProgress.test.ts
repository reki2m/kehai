import { describe, expect, it } from 'vitest'
import { buildEntryProgress } from './entryProgress'

const base = {
  filtersOk: true,
  windowOk: true,
  newsOk: true,
  spreadOk: true,
  edgeOk: true,
  atrFloorOk: true,
  sslLong: true,
  sslShort: false,
  adxOk: true,
  diLong: true,
  diShort: false,
  wtAgreeLong: true,
  wtAgreeShort: false,
  rsiLongOk: true,
  rsiShortOk: false,
  htfLong: false,
  htfShort: false,
  nearTrail: true,
  utFlipLong: false,
  utFlipShort: false,
  requireDi: true,
  requireWt: true,
  requireRsi: true,
  requireHtf: false,
}

describe('buildEntryProgress', () => {
  it('stays under 100% without UT flip (READY-like)', () => {
    const p = buildEntryProgress(base)
    expect(p.buy.pct).toBeGreaterThan(50)
    expect(p.buy.pct).toBeLessThan(100)
    expect(p.enterReady).toBe(false)
    expect(p.buy.missing).toContain('UTフリップ')
  })

  it('reaches 100% only with flip and all gates', () => {
    const p = buildEntryProgress({ ...base, utFlipLong: true })
    expect(p.buy.pct).toBe(100)
    expect(p.enterReady).toBe(true)
    expect(p.leading).toBe('BUY')
  })

  it('tracks sell side separately', () => {
    const p = buildEntryProgress({
      ...base,
      sslLong: false,
      sslShort: true,
      diLong: false,
      diShort: true,
      wtAgreeLong: false,
      wtAgreeShort: true,
      rsiLongOk: false,
      rsiShortOk: true,
      utFlipShort: true,
      nearTrail: true,
    })
    expect(p.sell.pct).toBe(100)
    expect(p.buy.pct).toBeLessThan(p.sell.pct)
    expect(p.leading).toBe('SELL')
  })
})
