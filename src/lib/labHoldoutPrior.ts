/**
 * Frozen holdout priors from 2025-01+ USDJPY Donchian audit.
 * Used to bias autonomous core evolution — never re-fit on live noise alone.
 * Full-span (2020–26) weak fingerprints also bias selectivity via labFullSpanPrior.
 */

import { fullSpanSuggestsDefend } from './labFullSpanPrior'

export interface HoldoutMonthPrior {
  ym: string
  net: number
  n: number
  win: number
}

/** From backtest/out/hf_holdout_audit.json (lock N70/ATR3/cool40/SL12/TP40). */
export const USDJPY_HOLDOUT_PRIOR = {
  from: '2025-01',
  meanMonthNet: 89.6,
  posMonthPct: 79.2,
  worstMonth: -106.5,
  bestMonth: 336.5,
  ev: 0.867,
  winPct: 56.5,
  tpd: 4.92,
  weakMonths: [
    { ym: '2025-06', net: -4.8, n: 138, win: 54.3 },
    { ym: '2025-09', net: -23.3, n: 68, win: 51.5 },
    { ym: '2026-04', net: -7.0, n: 52, win: 59.6 },
    { ym: '2026-07', net: -37.3, n: 34, win: 41.2 },
    { ym: '2026-12', net: -106.5, n: 32, win: 43.8 },
  ] as HoldoutMonthPrior[],
} as const

/** Pattern: low win + negative month → prefer selectivity (cool↑ atr↑). */
export function holdoutSuggestsSelective(input: {
  monthNet: number
  winPct: number | null
  n: number
}): boolean {
  if (input.n < 8) return false
  if (input.monthNet <= -50) return true
  if (input.monthNet < 0 && input.winPct != null && input.winPct < 48) return true
  if (
    USDJPY_HOLDOUT_PRIOR.weakMonths.some(
      (m) => m.win < 48 && input.winPct != null && input.winPct <= m.win + 2,
    )
  ) {
    return true
  }
  // 2020–26 weak fingerprints (e.g. 2020-style bleed) also tighten selectivity.
  return fullSpanSuggestsDefend(input)
}

/** Pattern: strong month like holdout best cluster → slight expand within bands. */
export function holdoutSuggestsExpand(input: {
  monthNet: number
  winPct: number | null
  n: number
}): boolean {
  return (
    input.n >= 15 &&
    input.monthNet >= 60 &&
    input.winPct != null &&
    input.winPct >= 55
  )
}
