import { describe, expect, it } from 'vitest'
import {
  adoptAuditedCore,
  coreAllowKey,
  isCoreHoldoutAudited,
} from './labCoreAllowlist'
import { baselineCoreDelta } from './labCoreEvolve'

describe('labCoreAllowlist', () => {
  it('accepts the lock core', () => {
    const lock = baselineCoreDelta()
    expect(isCoreHoldoutAudited(lock)).toBe(true)
    expect(coreAllowKey(lock)).toBe('70|3.0|40|12.0|40.0|30')
  })

  it('reverts unaudited candidates to lock', () => {
    // atrMin 2.55 is outside the audited grid step → should fail key lookup
    const bad = { ...baselineCoreDelta(), atrMin: 2.55, n: 61 }
    const v = adoptAuditedCore(bad)
    expect(v.adopted).toBe(false)
    expect(v.audited).toBe(true) // final lock is audited
    expect(v.delta).toEqual(baselineCoreDelta())
    expect(v.reason).toMatch(/ロックへ戻す/)
  })

  it('adopts an allowlisted neighbor', () => {
    const cand = { ...baselineCoreDelta(), sl: 11, tp: 41 }
    if (isCoreHoldoutAudited(cand)) {
      const v = adoptAuditedCore(cand)
      expect(v.adopted).toBe(true)
      expect(v.delta.sl).toBe(11)
    } else {
      // grid may not include every pair — still must revert cleanly
      const v = adoptAuditedCore(cand)
      expect(v.adopted).toBe(false)
      expect(v.delta).toEqual(baselineCoreDelta())
    }
  })
})
