/**
 * Live strategy lock — what the desk actually announces and tracks as the
 * primary signal path after holdout research (2025–26).
 *
 * Peak Drive remains in the UI as a retired research board (no live alerts).
 * Lab Donchian fade on USDJPY is the shipped live strategy; ops layers
 * (cloud sync, weekly gap, confirm broker, fleet gate, band evolve, ritual)
 * sit around it — see labProduct.ts.
 */
import { LAB_DONCHIAN_SPEC } from './labDonchian'

/** Primary live strategy id. */
export const LIVE_STRATEGY = 'lab-donchian-usdjpy' as const

/**
 * When false, Peak READY/GO must not speak or Discord-notify.
 * Desk Peak rows may still render for research / comparison.
 */
export const PEAK_LIVE_ALERTS = false

/** Short Japanese label for rules / ops copy. */
export const LIVE_STRATEGY_LABEL = 'ドル円ドンチャン逆張り'

export function liveStrategySummary(): string {
  const s = LAB_DONCHIAN_SPEC
  return (
    `${LIVE_STRATEGY_LABEL} · N${s.n}/ATR≥${s.atrMin}/cool${s.cool} · ` +
    `SL${s.sl}/TP${s.tp}/保有${s.hold}分 · +${s.beTrig}pで建値+${s.beLock}p · ` +
    `GMO ${s.spreadPips}p`
  )
}
