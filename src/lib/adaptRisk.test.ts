import { describe, expect, it } from 'vitest'
import { adaptRiskFromAtr } from './simpleSignal'

describe('adaptRiskFromAtr', () => {
  it('maps ATR 2.0 to Peak 12/24', () => {
    expect(adaptRiskFromAtr(2.0)).toEqual({ sl: 12, tp: 24 })
  })

  it('tightens for quiet EURUSD-like ATR', () => {
    const r = adaptRiskFromAtr(1.1)
    expect(r.sl).toBe(8)
    expect(r.tp).toBe(16)
  })

  it('widens for high-vola crosses but clamps at 16', () => {
    const r = adaptRiskFromAtr(2.87)
    expect(r.sl).toBe(16)
    expect(r.tp).toBe(32)
  })
})
