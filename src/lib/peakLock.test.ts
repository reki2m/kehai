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
})
