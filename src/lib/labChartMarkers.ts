/**
 * Chart arrows for the live lab strategy (Donchian fade).
 * Peak Drive hist markers stay in research / histPerf only — not on the live chart.
 */

import {
  donchianSignals,
  LAB_DONCHIAN_SPEC,
  type DonchianSpec,
} from './labDonchian'
import type { Candle } from './marketData'
import type { HistSignal } from './signalHistory'

/** Convert Donchian signals into chart markers (last `limit` only). */
export function labChartMarkers(
  candles: readonly Candle[],
  spec: DonchianSpec = LAB_DONCHIAN_SPEC,
  limit = 40,
): HistSignal[] {
  if (candles.length < spec.n + 2) return []
  const sigs = donchianSignals(candles as Candle[], spec)
  const out: HistSignal[] = []
  for (const s of sigs) {
    const bar = candles[s.index] ?? candles.find((c) => c.time === s.time)
    if (!bar) continue
    out.push({
      time: s.time,
      side: s.side,
      price: bar.close,
      prime: true,
      grade: 'A',
      track: 'lab',
      sizeHint: 1,
    })
  }
  return out.length > limit ? out.slice(-limit) : out
}
