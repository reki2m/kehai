import { describe, expect, it } from 'vitest'
import {
  crossedNyClose,
  getNyParts,
  nyDeskDayBounds,
  nyLocalToUtc,
  NY_CLOSE_HOUR,
} from './nyDeskDay'

describe('nyDeskDay', () => {
  it('maps NY local noon to the same calendar day parts', () => {
    // 2026-03-16 12:00 EDT ≈ 16:00 UTC
    const ms = Date.parse('2026-03-16T16:00:00Z')
    const p = getNyParts(ms)
    expect(p.y).toBe(2026)
    expect(p.m).toBe(3)
    expect(p.d).toBe(16)
    expect(p.h).toBe(12)
  })

  it('rolls the desk day at 17:00 America/New_York', () => {
    const close = nyLocalToUtc(2026, 3, 16, NY_CLOSE_HOUR)
    const before = nyDeskDayBounds(close - 60_000)
    const after = nyDeskDayBounds(close + 60_000)
    expect(before.endMs).toBe(close)
    expect(after.startMs).toBe(close)
    expect(crossedNyClose(close - 1_000, close + 1_000)).toBe(true)
    expect(crossedNyClose(close - 10_000, close - 1_000)).toBe(false)
  })

  it('does not roll at Japan midnight while NY session continues', () => {
    // 2026-03-17 00:00 JST = 2026-03-16 11:00 EDT
    const jstMidnight = Date.parse('2026-03-16T15:00:00Z')
    const b = nyDeskDayBounds(jstMidnight)
    const p = getNyParts(jstMidnight)
    expect(p.h).toBe(11)
    expect(b.endMs).toBe(nyLocalToUtc(p.y, p.m, p.d, NY_CLOSE_HOUR))
  })
})
