/**
 * Lab promotion gate (aligned with hf_other_pairs_search holdout survivors):
 *   mean ≥ 40p/月 · 勝月 ≥ 60% · 最悪月 > −200p
 * Window: 2025-01+. Failures stay research-only.
 */

export const LAB_HOLDOUT_FROM = '2025-01'

/** Strict: worst month must be greater than this (search used worst > -200). */
export const LAB_HOLDOUT_WORST_FLOOR = -200

export const LAB_HOLDOUT_MIN_MEAN_MONTH = 40

export const LAB_HOLDOUT_MIN_POS_MONTH = 0.6

export interface HoldoutScorecard {
  meanMonthNet: number
  /** 0–1 */
  posMonthPct: number
  worstMonthNet: number
  months?: number
  n?: number
}

export type HoldoutGateResult =
  | { ok: true }
  | { ok: false; reasons: string[] }

export function evaluateHoldoutGate(
  score: HoldoutScorecard,
): HoldoutGateResult {
  const reasons: string[] = []
  if (!(score.meanMonthNet >= LAB_HOLDOUT_MIN_MEAN_MONTH)) {
    reasons.push(
      `月次平均 ${score.meanMonthNet}p < ${LAB_HOLDOUT_MIN_MEAN_MONTH}p`,
    )
  }
  if (!(score.posMonthPct >= LAB_HOLDOUT_MIN_POS_MONTH)) {
    reasons.push(
      `勝月率 ${(score.posMonthPct * 100).toFixed(0)}% < ${LAB_HOLDOUT_MIN_POS_MONTH * 100}%`,
    )
  }
  if (!(score.worstMonthNet > LAB_HOLDOUT_WORST_FLOOR)) {
    reasons.push(
      `最悪月 ${score.worstMonthNet}p ≤ ${LAB_HOLDOUT_WORST_FLOOR}p（許容外）`,
    )
  }
  return reasons.length ? { ok: false, reasons } : { ok: true }
}
