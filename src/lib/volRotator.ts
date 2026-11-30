/**
 * Auto-select the liveliest tradeable FX pair by recent M1 ATR (pips).
 * Heavy desk rotates only while flat.
 */

import { atr } from './indicators'
import { fetchLiveCandles } from './liveRates'
import type { Candle } from './marketData'
import { getPair, PAIRS, type PairId } from './pairs'
import { isTradeablePair } from './contextWatch'
import { SIMPLE } from './simpleSignal'

export const VOL_ROTATOR_IDS: PairId[] = PAIRS.filter(
  (p) => p.kind === 'fx' && isTradeablePair(p.id),
).map((p) => p.id)

export interface VolRankRow {
  pairId: PairId
  label: string
  atrPips: number
  bars: number
  source: string
  error?: string
}

export interface VolRankResult {
  rows: VolRankRow[]
  bestId: PairId | null
  at: number
}

function lastAtrPips(pairId: PairId, candles: Candle[]): number {
  const pair = getPair(pairId)
  const series = atr(candles, 14)
  if (!series.length) return 0
  const last = series[series.length - 1]!
  return last.value / pair.pip
}

/** Fetch M1 for each FX pair and rank by ATR pips (desc). */
export async function rankPairsByVol(
  ids: PairId[] = VOL_ROTATOR_IDS,
): Promise<VolRankResult> {
  const at = Math.floor(Date.now() / 1000)
  const settled = await Promise.all(
    ids.map(async (id) => {
      const pair = getPair(id)
      try {
        const live = await fetchLiveCandles(id, '1m')
        const window =
          live.candles.length > 180
            ? live.candles.slice(-180)
            : live.candles
        if (window.length < 40) {
          return {
            pairId: id,
            label: pair.label,
            atrPips: 0,
            bars: window.length,
            source: live.source,
            error: '足不足',
          } satisfies VolRankRow
        }
        const atrPips = lastAtrPips(id, window)
        return {
          pairId: id,
          label: pair.label,
          atrPips: Math.round(atrPips * 100) / 100,
          bars: window.length,
          source: live.source,
        } satisfies VolRankRow
      } catch (e) {
        return {
          pairId: id,
          label: pair.label,
          atrPips: 0,
          bars: 0,
          source: '—',
          error: e instanceof Error ? e.message : '取得失敗',
        } satisfies VolRankRow
      }
    }),
  )

  const rows = [...settled].sort((a, b) => b.atrPips - a.atrPips)
  const best =
    rows.find(
      (r) =>
        !r.error &&
        r.atrPips >= SIMPLE.minAtrPips &&
        Number.isFinite(r.atrPips),
    ) ?? null

  return { rows, bestId: best?.pairId ?? null, at }
}

/**
 * Hysteresis: only leave current if challenger is clearly livelier.
 * Avoids flip-flop on nearly equal ATR.
 */
export function pickVolRotation(
  current: PairId,
  ranks: VolRankRow[],
  opts?: { minAtr?: number; relLift?: number; absLift?: number },
): PairId | null {
  const minAtr = opts?.minAtr ?? SIMPLE.minAtrPips
  const relLift = opts?.relLift ?? 1.1
  const absLift = opts?.absLift ?? 0.25
  const viable = ranks.filter(
    (r) => !r.error && r.atrPips >= minAtr && Number.isFinite(r.atrPips),
  )
  if (!viable.length) return null
  const best = viable[0]!
  if (best.pairId === current) return null
  const cur = viable.find((r) => r.pairId === current)
  if (!cur) return best.pairId
  if (
    best.atrPips >= cur.atrPips * relLift &&
    best.atrPips - cur.atrPips >= absLift
  ) {
    return best.pairId
  }
  return null
}
