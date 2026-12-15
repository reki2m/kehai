/**
 * Bounded core evolution for lab Donchian.
 * Baseline LAB_DONCHIAN_SPEC stays the research lock; live may drift inside bands
 * only when journal + shadow + 2025+ holdout priors agree.
 */

import {
  LAB_DONCHIAN_SPEC,
  type DonchianSpec,
} from './labDonchian'
import {
  holdoutSuggestsExpand,
  holdoutSuggestsSelective,
} from './labHoldoutPrior'
import { labJournalStats, type LabJournalTrade } from './labJournal'
import type { LedgerTrade } from './shadowLedger'
import { rollupWindows } from './shadowLedger'

/** Hard bands — never leave this box (anti-overfit). */
export const CORE_BANDS = {
  n: { min: 60, max: 80, step: 5 },
  atrMin: { min: 2.5, max: 3.5, step: 0.1 },
  cool: { min: 30, max: 50, step: 5 },
  sl: { min: 10, max: 14, step: 1 },
  tp: { min: 35, max: 45, step: 1 },
  hold: { min: 25, max: 35, step: 5 },
} as const

export type CoreKnob = keyof typeof CORE_BANDS

export interface LabCoreDelta {
  n: number
  atrMin: number
  cool: number
  sl: number
  tp: number
  hold: number
}

export interface LabCoreEvolveResult {
  delta: LabCoreDelta
  spec: DonchianSpec
  changed: boolean
  reasons: string[]
}

function clamp(v: number, min: number, max: number, step: number): number {
  const c = Math.min(max, Math.max(min, v))
  const n = Math.round((c - min) / step) * step + min
  return Math.round(n * 1000) / 1000
}

export function baselineCoreDelta(): LabCoreDelta {
  const s = LAB_DONCHIAN_SPEC
  return {
    n: s.n,
    atrMin: s.atrMin,
    cool: s.cool,
    sl: s.sl,
    tp: s.tp,
    hold: s.hold,
  }
}

export function applyCoreDelta(
  base: DonchianSpec,
  delta: LabCoreDelta,
): DonchianSpec {
  return {
    ...base,
    n: clamp(delta.n, CORE_BANDS.n.min, CORE_BANDS.n.max, CORE_BANDS.n.step),
    atrMin: clamp(
      delta.atrMin,
      CORE_BANDS.atrMin.min,
      CORE_BANDS.atrMin.max,
      CORE_BANDS.atrMin.step,
    ),
    cool: clamp(
      delta.cool,
      CORE_BANDS.cool.min,
      CORE_BANDS.cool.max,
      CORE_BANDS.cool.step,
    ),
    sl: clamp(delta.sl, CORE_BANDS.sl.min, CORE_BANDS.sl.max, CORE_BANDS.sl.step),
    tp: clamp(delta.tp, CORE_BANDS.tp.min, CORE_BANDS.tp.max, CORE_BANDS.tp.step),
    hold: clamp(
      delta.hold,
      CORE_BANDS.hold.min,
      CORE_BANDS.hold.max,
      CORE_BANDS.hold.step,
    ),
  }
}

/**
 * Evolve core inside bands from live evidence + holdout priors.
 * One step per call — never jumps to band edge in a single update.
 */
export function evolveLabCore(input: {
  journal: readonly LabJournalTrade[]
  shadow: readonly LedgerTrade[]
  prev?: LabCoreDelta | null
  nowMs?: number
}): LabCoreEvolveResult {
  const now = input.nowMs ?? Date.now()
  const prev = input.prev ?? baselineCoreDelta()
  const j = labJournalStats(input.journal, 30)
  const shadow = rollupWindows(input.shadow, now)
  const reasons: string[] = []
  let { n, atrMin, cool, sl, tp, hold } = prev

  const selective = holdoutSuggestsSelective({
    monthNet: shadow.month.netPips,
    winPct: j.winRate ?? shadow.month.winRate,
    n: Math.max(j.closedN, shadow.month.n),
  })
  const expand = holdoutSuggestsExpand({
    monthNet: shadow.month.netPips,
    winPct: j.winRate ?? shadow.month.winRate,
    n: shadow.month.n,
  })

  if (selective) {
    cool = Math.min(CORE_BANDS.cool.max, cool + CORE_BANDS.cool.step)
    atrMin = Math.min(CORE_BANDS.atrMin.max, atrMin + CORE_BANDS.atrMin.step)
    reasons.push('holdout型の弱い月パターン→選択性アップ（cool/ATR）')
  } else if (expand) {
    atrMin = Math.max(CORE_BANDS.atrMin.min, atrMin - CORE_BANDS.atrMin.step)
    cool = Math.max(CORE_BANDS.cool.min, cool - CORE_BANDS.cool.step)
    reasons.push('holdout型の強い月→感度を少し戻す')
  }

  if (j.closedN >= 10 && j.avgNet != null && j.avgNet <= -2.5) {
    sl = Math.max(CORE_BANDS.sl.min, sl - CORE_BANDS.sl.step)
    reasons.push('手動EV悪化→損切を1p締める（帯内）')
  } else if (j.closedN >= 10 && j.avgNet != null && j.avgNet >= 2) {
    tp = Math.min(CORE_BANDS.tp.max, tp + CORE_BANDS.tp.step)
    reasons.push('手動EV好調→利確を1p広げる（帯内）')
  }

  if (shadow.month.n >= 20 && shadow.month.winRate < 45) {
    n = Math.min(CORE_BANDS.n.max, n + CORE_BANDS.n.step)
    reasons.push('影の勝率低下→Nを長くしてノイズ低減')
  } else if (shadow.month.n >= 20 && shadow.month.winRate >= 60 && expand) {
    n = Math.max(CORE_BANDS.n.min, n - CORE_BANDS.n.step)
    reasons.push('影の勝率高く拡大局面→Nを少し短く')
  }

  // Mean-revert toward lock when evidence is thin.
  if (j.closedN < 5 && shadow.month.n < 10) {
    const base = baselineCoreDelta()
    n = Math.round((n + base.n) / 2 / CORE_BANDS.n.step) * CORE_BANDS.n.step
    cool = Math.round((cool + base.cool) / 2 / CORE_BANDS.cool.step) * CORE_BANDS.cool.step
    reasons.push('サンプル不足→ロック寄りへ緩やか復帰')
  }

  const raw: LabCoreDelta = { n, atrMin, cool, sl, tp, hold }
  const spec = applyCoreDelta(LAB_DONCHIAN_SPEC, raw)
  const delta: LabCoreDelta = {
    n: spec.n,
    atrMin: spec.atrMin,
    cool: spec.cool,
    sl: spec.sl,
    tp: spec.tp,
    hold: spec.hold,
  }
  const base = baselineCoreDelta()
  const changed =
    delta.n !== base.n ||
    delta.atrMin !== base.atrMin ||
    delta.cool !== base.cool ||
    delta.sl !== base.sl ||
    delta.tp !== base.tp ||
    delta.hold !== base.hold

  if (!changed && reasons.length === 0) {
    reasons.push('コアはロック値を維持（帯内進化なし）')
  }

  return {
    delta,
    spec,
    changed,
    reasons: reasons.slice(0, 4),
  }
}
