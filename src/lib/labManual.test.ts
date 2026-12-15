import { describe, expect, it } from 'vitest'
import { labManualStats, slipPips, type LabManualEntry } from './labManual'
import { labOrderCard, LAB_DONCHIAN_SPEC } from './labDonchian'

const e = (over: Partial<LabManualEntry>): LabManualEntry => ({
  id: 'x',
  signalTime: 1000,
  side: 'BUY',
  refPrice: 150,
  actionableAt: 1060,
  ackAt: 1075,
  fillPrice: 150.004,
  pip: 0.01,
  ...over,
})

describe('labManual', () => {
  it('slippage is adverse-positive for both sides', () => {
    expect(slipPips(e({ side: 'BUY', fillPrice: 150.004 }))).toBe(0.4)
    expect(slipPips(e({ side: 'SELL', fillPrice: 149.996 }))).toBe(0.4)
    expect(slipPips(e({ side: 'SELL', fillPrice: 150.004 }))).toBe(-0.4)
    expect(slipPips(e({ fillPrice: null }))).toBeNull()
  })

  it('summarises reaction time and the share within 60/120s', () => {
    const st = labManualStats([
      e({ ackAt: 1070 }), // 10s
      e({ ackAt: 1100 }), // 40s
      e({ ackAt: 1200 }), // 140s
    ])
    expect(st.n).toBe(3)
    expect(st.avgReactSec).toBe(63)
    expect(st.within60).toBe(67)
    expect(st.within120).toBe(67)
  })

  it('empty log returns nulls', () => {
    expect(labManualStats([])).toMatchObject({ n: 0, avgReactSec: null, avgSlip: null })
  })
})

describe('labOrderCard', () => {
  it('SELL: stop above, BE trigger below, lock just below entry, exit by hold', () => {
    const c = labOrderCard('SELL', 150, 6000)
    expect(c.sideJa).toBe('売り')
    expect(c.stop).toBeCloseTo(150 + LAB_DONCHIAN_SPEC.sl * 0.01, 6)
    expect(c.beTrigger).toBeCloseTo(149.9, 6)
    expect(c.beLockPrice).toBeCloseTo(149.99, 6)
    expect(c.exitBy).toBe(6000 + LAB_DONCHIAN_SPEC.hold * 60)
  })
  it('BUY mirrors', () => {
    const c = labOrderCard('BUY', 150, 6000)
    expect(c.stop).toBeCloseTo(150 - LAB_DONCHIAN_SPEC.sl * 0.01, 6)
    expect(c.beTrigger).toBeCloseTo(150.1, 6)
    expect(c.beLockPrice).toBeCloseTo(150.01, 6)
  })
})
