import { describe, expect, it } from 'vitest'
import { evaluateHoldoutGate } from './labHoldoutGate'

describe('evaluateHoldoutGate', () => {
  it('passes USDJPY-like and EURJPY slot-like scores', () => {
    expect(
      evaluateHoldoutGate({
        meanMonthNet: 89.6,
        posMonthPct: 0.792,
        worstMonthNet: -106.5,
      }).ok,
    ).toBe(true)
    expect(
      evaluateHoldoutGate({
        meanMonthNet: 43.8,
        posMonthPct: 0.609,
        worstMonthNet: -185,
      }).ok,
    ).toBe(true)
  })

  it('rejects weak mean / bad worst month', () => {
    const weak = evaluateHoldoutGate({
      meanMonthNet: 24.2,
      posMonthPct: 0.565,
      worstMonthNet: -130,
    })
    expect(weak.ok).toBe(false)
    if (!weak.ok) expect(weak.reasons.some((r) => r.includes('月次平均'))).toBe(true)

    const blowup = evaluateHoldoutGate({
      meanMonthNet: 50,
      posMonthPct: 0.7,
      worstMonthNet: -200,
    })
    expect(blowup.ok).toBe(false)
  })
})
