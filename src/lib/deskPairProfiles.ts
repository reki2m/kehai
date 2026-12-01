/**
 * Per-pair Peak profiles for desk FX (USDJPY stays on global SIMPLE lock).
 * Chosen via scripts/search_desk_pair_logic.ts on Dukascopy M1 (GMO spread adj.).
 */
import type { PairId } from './pairs'
import type { PeakPolicy } from './traderBrain'

export interface DeskPairProfile {
  pairId: PairId
  /** Fixed SL/TP for this pair (useFixedRisk). */
  slPips: number
  tpPips: number
  maxHoldBars: number
  beTriggerPips: number
  beLockPips: number
  entryCooldownBars: number
  adxMin: number
  adxPrime: number
  minAtrPips: number
  requireHtf: boolean
  requireWt: boolean
  requireDi: boolean
  requireRsi: boolean
  useFixedRisk: boolean
  /** Downrank / avoid GO when hist edge is weak. */
  softAvoid: boolean
  /** Short operator note. */
  note: string
  /** Hist snapshot used to lock the profile. */
  verified: {
    period: string
    n: number
    wr: number
    dailyGmo: number
    evGmo: number
  }
}

/** USDJPY is intentionally absent — uses SIMPLE / brain defaults. */
export const DESK_PAIR_PROFILES: Partial<Record<PairId, DeskPairProfile>> = {
  EURJPY: {
    pairId: 'EURJPY',
    slPips: 16,
    tpPips: 40,
    maxHoldBars: 90,
    beTriggerPips: 16,
    beLockPips: 2,
    entryCooldownBars: 15,
    adxMin: 24,
    adxPrime: 28,
    minAtrPips: 2.0,
    requireHtf: false,
    requireWt: true,
    requireDi: true,
    requireRsi: true,
    useFixedRisk: true,
    softAvoid: false,
    note: 'ユロ円 · SL16/TP40 · ATR≥2 · cool15',
    verified: {
      period: '2026-08〜10 Dukascopy · GMO0.4',
      n: 50,
      wr: 52,
      dailyGmo: 8.12,
      evGmo: 5.52,
    },
  },
  EURUSD: {
    pairId: 'EURUSD',
    slPips: 12,
    tpPips: 18,
    maxHoldBars: 90,
    beTriggerPips: 12,
    beLockPips: 2,
    entryCooldownBars: 15,
    adxMin: 28,
    adxPrime: 32,
    minAtrPips: 1.4,
    requireHtf: true,
    requireWt: true,
    requireDi: true,
    requireRsi: true,
    useFixedRisk: true,
    softAvoid: false,
    note: 'ユロドル · HTF必須 · ADX28 · SL12/TP18（厳選）',
    verified: {
      period: '2026-08〜10 Dukascopy · GMO0.3',
      n: 8,
      wr: 75,
      dailyGmo: 5.55,
      evGmo: 5.55,
    },
  },
  AUDJPY: {
    pairId: 'AUDJPY',
    slPips: 14,
    tpPips: 35,
    maxHoldBars: 90,
    beTriggerPips: 14,
    beLockPips: 2,
    entryCooldownBars: 15,
    adxMin: 22,
    adxPrime: 28,
    minAtrPips: 1.2,
    requireHtf: false,
    requireWt: true,
    requireDi: true,
    requireRsi: true,
    useFixedRisk: true,
    softAvoid: false,
    note: '豪ドル円 · SL14/TP35 · cool15',
    verified: {
      period: 'Dukascopy avail · GMO0.5',
      n: 106,
      wr: 50.9,
      dailyGmo: 1.02,
      evGmo: 0.48,
    },
  },
  GBPJPY: {
    pairId: 'GBPJPY',
    slPips: 8,
    tpPips: 12,
    maxHoldBars: 60,
    beTriggerPips: 8,
    beLockPips: 2,
    entryCooldownBars: 15,
    adxMin: 22,
    adxPrime: 28,
    minAtrPips: 2.4,
    requireHtf: false,
    requireWt: true,
    requireDi: true,
    requireRsi: true,
    useFixedRisk: true,
    softAvoid: false,
    note: 'ポンド円 · 短期 SL8/TP12 · ATR≥2.4（スプレッド厚い）',
    verified: {
      period: '2026-10 Dukascopy · GMO0.9',
      n: 10,
      wr: 80,
      dailyGmo: 4.33,
      evGmo: 2.6,
    },
  },
}

export function getDeskPairProfile(
  pairId: PairId | undefined | null,
): DeskPairProfile | null {
  if (!pairId) return null
  return DESK_PAIR_PROFILES[pairId] ?? null
}

/**
 * Overlay desk pair locks onto the live brain policy for one evaluation.
 * USDJPY → policy unchanged (Peak Heavy50 lock).
 */
export function mergePeakPolicyForPair(
  policy: PeakPolicy | null | undefined,
  pairId: PairId,
): PeakPolicy | null {
  if (!policy) return null
  const desk = getDeskPairProfile(pairId)
  if (!desk) return policy

  const softAvoidPairs = new Set(policy.softAvoidPairs)
  if (desk.softAvoid) softAvoidPairs.add(pairId)

  return {
    ...policy,
    slPips: desk.slPips,
    tpPips: desk.tpPips,
    maxHoldBars: desk.maxHoldBars,
    beTriggerPips: desk.beTriggerPips,
    beLockPips: desk.beLockPips,
    entryCooldownBars: desk.entryCooldownBars,
    adxMin: desk.adxMin,
    adxPrime: desk.adxPrime,
    minAtrPips: desk.minAtrPips,
    requireRsi: desk.requireRsi,
    requireWt: desk.requireWt,
    requireDi: desk.requireDi,
    softAvoidPairs: [...softAvoidPairs],
  }
}
