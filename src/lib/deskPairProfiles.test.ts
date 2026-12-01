import { describe, expect, it } from 'vitest'
import {
  DESK_PAIR_PROFILES,
  getDeskPairProfile,
  mergePeakPolicyForPair,
} from './deskPairProfiles'
import { defaultBrain } from './traderBrain'
import { evaluateSimple } from './simpleSignal'
import { getPair } from './pairs'
import type { Candle } from './marketData'

function synth(n: number, start = 1.1): Candle[] {
  const out: Candle[] = []
  let px = start
  const t0 = 1_700_000_000
  for (let i = 0; i < n; i++) {
    px += (i % 7 === 0 ? 0.002 : -0.001)
    out.push({
      time: t0 + i * 60,
      open: px,
      high: px + 0.003,
      low: px - 0.003,
      close: px,
      volume: 1,
    })
  }
  return out
}

describe('deskPairProfiles', () => {
  it('locks non-USDJPY profiles and leaves USDJPY null', () => {
    expect(getDeskPairProfile('USDJPY')).toBeNull()
    expect(getDeskPairProfile('EURJPY')?.slPips).toBe(16)
    expect(getDeskPairProfile('EURUSD')?.requireHtf).toBe(true)
    expect(getDeskPairProfile('AUDJPY')?.tpPips).toBe(35)
    expect(getDeskPairProfile('GBPJPY')?.maxHoldBars).toBe(60)
    expect(Object.keys(DESK_PAIR_PROFILES)).toEqual(
      expect.arrayContaining(['EURJPY', 'EURUSD', 'AUDJPY', 'GBPJPY']),
    )
  })

  it('mergePeakPolicyForPair overlays desk locks', () => {
    const brain = defaultBrain()
    const merged = mergePeakPolicyForPair(brain.policy, 'EURJPY')!
    expect(merged.slPips).toBe(16)
    expect(merged.tpPips).toBe(40)
    expect(merged.minAtrPips).toBe(2)
    const usd = mergePeakPolicyForPair(brain.policy, 'USDJPY')!
    expect(usd.slPips).toBe(brain.policy.slPips)
  })

  it('evaluateSimple uses fixed desk SL/TP on EURJPY', () => {
    const sig = evaluateSimple(synth(220, 160), getPair('EURJPY'))
    // Even on WAIT, risk distances reflect profile when computed for empty —
    // cfg is applied; stopDistance uses cfg before entry. Check profile path via merge.
    const withPolicy = evaluateSimple(
      synth(220, 160),
      getPair('EURJPY'),
      [],
      mergePeakPolicyForPair(defaultBrain().policy, 'EURJPY'),
    )
    expect(withPolicy.slPips === 16 || withPolicy.action === 'WAIT').toBe(true)
    // When WAIT without entryPrice, slPips still comes from atrRisk with fixed profile
    expect(withPolicy.slPips).toBe(16)
    expect(withPolicy.tpPips).toBe(40)
    void sig
  })
})
