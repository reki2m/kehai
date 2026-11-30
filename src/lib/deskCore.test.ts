import { describe, expect, it } from 'vitest'
import {
  DESK_CORE_IDS,
  deskRiskFromAtr,
  isDeskCorePair,
  levelsFromRisk,
  scoreDeskPick,
} from './deskCore'
import type { SimpleSignal } from './simpleSignal'
import { buildEntryProgress } from './entryProgress'

function stubSig(
  partial: Partial<SimpleSignal> & {
    action: SimpleSignal['action']
    leadingPct?: number
  },
): SimpleSignal {
  const leadingPct = partial.leadingPct ?? 40
  const progress = buildEntryProgress({
    filtersOk: partial.filtersOk ?? true,
    windowOk: true,
    newsOk: true,
    spreadOk: true,
    edgeOk: true,
    atrFloorOk: true,
    sslLong: leadingPct >= 50,
    sslShort: false,
    adxOk: true,
    diLong: true,
    diShort: false,
    wtAgreeLong: true,
    wtAgreeShort: false,
    rsiLongOk: true,
    rsiShortOk: false,
    htfLong: false,
    htfShort: false,
    nearTrail: false,
    utFlipLong: partial.action === 'BUY',
    utFlipShort: false,
    requireDi: true,
    requireWt: true,
    requireRsi: true,
    requireHtf: false,
  })
  return {
    session: 'london',
    sessionLabel: 'test',
    reason: 't',
    spreadPips: 0.2,
    stopDistance: 0.12,
    takeProfitDistance: 0.24,
    slPips: 12,
    tpPips: 24,
    utFlip: false,
    sslSide: 'flat',
    filtersOk: true,
    trailDistancePips: null,
    trailPrice: null,
    entryPrice: null,
    stopPrice: null,
    takeProfitPrice: null,
    readySide: null,
    grade: 'A',
    quality: 60,
    prime: true,
    track: null,
    sizeHint: 1,
    layers: [],
    progress,
    utKey: 2,
    utAtr: 7,
    sslLen: 10,
    ...partial,
    label: partial.label ?? partial.action,
  }
}

describe('deskCore', () => {
  it('locks the five trade pairs', () => {
    expect([...DESK_CORE_IDS]).toEqual([
      'USDJPY',
      'EURJPY',
      'EURUSD',
      'AUDJPY',
      'GBPJPY',
    ])
    expect(isDeskCorePair('USDJPY')).toBe(true)
    expect(isDeskCorePair('GBPJPY')).toBe(true)
    expect(isDeskCorePair('USDCHF')).toBe(false)
  })

  it('ranks entry actions above idle wait', () => {
    const buy = scoreDeskPick(stubSig({ action: 'BUY', quality: 80 }), 2.2)
    const wait = scoreDeskPick(
      stubSig({ action: 'WAIT', quality: 40, leadingPct: 40 }),
      2.2,
    )
    expect(buy).toBeGreaterThan(wait)
  })

  it('maps each pair ATR to live SL/TP when vola is on', () => {
    expect(deskRiskFromAtr(0)).toEqual({ sl: 12, tp: 24 })
    expect(deskRiskFromAtr(2.0)).toEqual({ sl: 12, tp: 24 })
    expect(deskRiskFromAtr(1.1).sl).toBe(8)
    expect(deskRiskFromAtr(2.87).sl).toBe(16)
    const lv = levelsFromRisk('USDJPY', 150, 12, 24, true)
    expect(lv.stopPrice).toBeCloseTo(149.88, 5)
    expect(lv.takeProfitPrice).toBeCloseTo(150.24, 5)
  })

  it('penalizes thin ATR under Peak floor', () => {
    const thick = scoreDeskPick(stubSig({ action: 'WAIT' }), 2.0)
    const thin = scoreDeskPick(stubSig({ action: 'WAIT' }), 0.8)
    expect(thick).toBeGreaterThan(thin)
  })
})
