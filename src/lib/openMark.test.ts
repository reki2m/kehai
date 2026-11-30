import { describe, expect, it } from 'vitest'
import { computeOpenLevels, floatingOpenPips } from './openMark'

describe('floatingOpenPips', () => {
  it('marks BUY vs bid and SELL vs ask', () => {
    expect(
      floatingOpenPips({
        side: 'BUY',
        expectedEntry: 150,
        bid: 150.1,
        ask: 150.12,
        pip: 0.01,
      }),
    ).toBe(10)
    expect(
      floatingOpenPips({
        side: 'SELL',
        expectedEntry: 150,
        bid: 149.9,
        ask: 149.92,
        pip: 0.01,
      }),
    ).toBe(8)
  })
})

describe('computeOpenLevels', () => {
  it('raises SL to BE lock when armed', () => {
    const lv = computeOpenLevels({
      side: 'BUY',
      entry: 150,
      slPips: 12,
      tpPips: 24,
      pip: 0.01,
      beTriggerPips: 12,
      beLockPips: 2,
      openPips: 12,
      beArmed: false,
    })
    expect(lv.beArmed).toBe(true)
    expect(lv.sl).toBeCloseTo(150.02, 5)
    expect(lv.tp).toBeCloseTo(150.24, 5)
  })
})
