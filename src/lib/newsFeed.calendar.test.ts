import { describe, expect, it } from 'vitest'
import { isJstMorningBand, jstHourFromSec } from './newsFeed'

describe('calendar JST morning band', () => {
  it('flags 07–08 JST as morning band', () => {
    // 2026-12-16 07:30 JST = 2026-12-15 22:30 UTC
    const morning = Math.floor(Date.UTC(2026, 11, 15, 22, 30, 0) / 1000)
    expect(jstHourFromSec(morning)).toBe(7)
    expect(isJstMorningBand(morning)).toBe(true)

    // 08:50 JST = 23:50 UTC previous day
    const jpyPrint = Math.floor(Date.UTC(2026, 11, 15, 23, 50, 0) / 1000)
    expect(jstHourFromSec(jpyPrint)).toBe(8)
    expect(isJstMorningBand(jpyPrint)).toBe(true)

    // 16:00 JST = 07:00 UTC
    const uk = Math.floor(Date.UTC(2026, 11, 16, 7, 0, 0) / 1000)
    expect(isJstMorningBand(uk)).toBe(false)
  })
})
