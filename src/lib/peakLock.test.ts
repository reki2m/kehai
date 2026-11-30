import { describe, expect, it } from 'vitest'
import { SIMPLE } from './simpleSignal'

/** Guard against accidental exit-param drift. */
describe('Peak Drive exit lock', () => {
  it('keeps verified BE / hold / risk', () => {
    expect(SIMPLE.slPips).toBe(12)
    expect(SIMPLE.tpPips).toBe(24)
    expect(SIMPLE.maxHoldBars).toBe(75)
    expect(SIMPLE.beTriggerPips).toBe(12)
    expect(SIMPLE.beLockPips).toBe(2)
    expect(SIMPLE.maxLossPips).toBe(12)
    expect(SIMPLE.adxMin).toBe(24)
    expect(SIMPLE.requireHtf).toBe(false)
  })

  it('locks Heavy 50 size path without day-count throttle', () => {
    expect(SIMPLE.lots).toBe(50)
    expect(
      Object.prototype.hasOwnProperty.call(SIMPLE, 'maxTradesPerDay'),
    ).toBe(false)
    expect(SIMPLE.dailyLossCapPips).toBe(12)
    expect(SIMPLE.entryCooldownBars).toBe(20)
    expect(SIMPLE.minAtrPips).toBe(1.6)
    expect(SIMPLE.yenPerPip).toBe(5000)
  })
})


