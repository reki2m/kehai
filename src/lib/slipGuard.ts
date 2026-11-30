/**
 * Real-fill slip stats → warn / soft-block for new entries.
 * Uses closed trades with recorded slip (broker fills).
 */

import type { ClosedTrade, SessionStatsState } from './sessionStats'

export type SlipLevel = 'ok' | 'warn' | 'block' | 'unknown'

export interface SlipStatus {
  level: SlipLevel
  samples: number
  recentAvg: number
  todayAvg: number
  p90: number
  label: string
  /** Soft: show warn but allow entry. */
  warnsEntry: boolean
  /** Hard: block new marks when samples enough. */
  blocksEntry: boolean
}

/** Need this many slip samples before warn/block. */
export const SLIP_MIN_SAMPLES = 5
/** Recent window (trades). */
export const SLIP_RECENT_N = 12
export const SLIP_WARN_AVG = 0.35
export const SLIP_BLOCK_AVG = 0.55
export const SLIP_WARN_P90 = 0.6
export const SLIP_BLOCK_P90 = 1.0

function jstDateKey(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms))
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0
  const i = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  )
  return sorted[i]!
}

function avg(xs: number[]): number {
  if (!xs.length) return 0
  return Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 100) / 100
}

/** Trades that recorded slip or an actual entry fill. */
export function slipSamples(closed: ClosedTrade[]): ClosedTrade[] {
  return closed.filter((t) => t.slipPips > 0 || t.actualEntry != null)
}

export function evaluateSlip(
  state: SessionStatsState,
  asOfMs = Date.now(),
): SlipStatus {
  const samples = slipSamples(state.closed)
  if (samples.length === 0) {
    return {
      level: 'unknown',
      samples: 0,
      recentAvg: 0,
      todayAvg: 0,
      p90: 0,
      label: 'ズレ実績なし · 約定記録を蓄積',
      warnsEntry: false,
      blocksEntry: false,
    }
  }

  const recent = [...samples]
    .sort((a, b) => b.closedAt - a.closedAt)
    .slice(0, SLIP_RECENT_N)
  const slips = recent.map((t) => t.slipPips).sort((a, b) => a - b)
  const recentAvg = avg(slips)
  const p90 = Math.round(percentile(slips, 90) * 100) / 100

  const todayKey = jstDateKey(asOfMs)
  const todaySlips = samples
    .filter((t) => jstDateKey(t.closedAt) === todayKey)
    .map((t) => t.slipPips)
  const todayAvg = avg(todaySlips)

  const enough = samples.length >= SLIP_MIN_SAMPLES
  let level: SlipLevel = 'ok'
  let label = `直近ズレ平均 ${recentAvg}p · P90 ${p90}p（${samples.length}本）`

  if (
    enough &&
    (recentAvg >= SLIP_BLOCK_AVG ||
      p90 >= SLIP_BLOCK_P90 ||
      (todaySlips.length >= 3 && todayAvg >= SLIP_BLOCK_AVG))
  ) {
    level = 'block'
    label = `約定ズレ過大 平均${recentAvg}p / P90 ${p90}p · 新規停止`
  } else if (
    enough &&
    (recentAvg >= SLIP_WARN_AVG ||
      p90 >= SLIP_WARN_P90 ||
      (todaySlips.length >= 2 && todayAvg >= SLIP_WARN_AVG))
  ) {
    level = 'warn'
    label = `約定ズレ注意 平均${recentAvg}p / P90 ${p90}p · 確認してから入る`
  }

  return {
    level,
    samples: samples.length,
    recentAvg,
    todayAvg,
    p90,
    label,
    warnsEntry: level === 'warn',
    blocksEntry: level === 'block',
  }
}
