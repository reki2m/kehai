/**
 * Heavy desk core FX — trade targets only.
 * Always run the locked Peak filters; operator picks the chart manually.
 */

import { atr } from './indicators'
import { fetchLiveCandles } from './liveRates'
import type { Candle } from './marketData'
import { getPair, type PairId } from './pairs'
import {
  atrRiskPips,
  evaluateSimple,
  SIMPLE,
  type SimpleSignal,
} from './simpleSignal'
import type { PeakPolicy } from './traderBrain'
import type { FxSession } from './apex'

/** Locked desk universe. */
export const DESK_CORE_IDS: readonly PairId[] = [
  'USDJPY',
  'EURJPY',
  'EURUSD',
  'AUDJPY',
  'GBPJPY',
] as const

/**
 * Desk fill pace: ~1.6 / pair → ≈8 toward soft ~10/day.
 * Linked same-side GOs do not scale linearly with pair count.
 */
export const DESK_PACE_PER_PAIR = 1.6
export const DESK_PACE_TARGET = Math.round(
  DESK_CORE_IDS.length * DESK_PACE_PER_PAIR,
)
export const DESK_PACE_SOFT_CAP = 10

export function isDeskCorePair(id: PairId): boolean {
  return (DESK_CORE_IDS as readonly string[]).includes(id)
}

export interface DeskPickRow {
  pairId: PairId
  label: string
  atrPips: number
  action: SimpleSignal['action']
  labelAction: string
  reason: string
  quality: number
  progressPct: number
  progressSide: 'BUY' | 'SELL' | null
  filtersOk: boolean
  /** Combined “取れそう” score — ATR + Peak progress / entry. */
  pickScore: number
  bars: number
  source: string
  /** Last M1 close — used for entry picker expected price. */
  mid: number | null
  session: FxSession | null
  sessionLabel: string | null
  slPips: number
  tpPips: number
  /** Peak entry / SL / TP prices when GO or READY (else null). */
  entryPrice: number | null
  stopPrice: number | null
  takeProfitPrice: number | null
  grade: string
  error?: string
}

export interface DeskPickResult {
  rows: DeskPickRow[]
  /** Highest pickScore among viable rows. */
  bestId: PairId | null
  at: number
}

function lastAtrPips(pairId: PairId, candles: Candle[]): number {
  const pair = getPair(pairId)
  const series = atr(candles, 14)
  if (!series.length) return 0
  return series[series.length - 1]!.value / pair.pip
}

/** Provisional SL/TP prices from a reference mid when GO entry is absent. */
export function levelsFromRisk(
  pairId: PairId,
  ref: number,
  slPips: number,
  tpPips: number,
  long: boolean,
): { stopPrice: number; takeProfitPrice: number } {
  const pip = getPair(pairId).pip
  return {
    stopPrice: long ? ref - slPips * pip : ref + slPips * pip,
    takeProfitPrice: long ? ref + tpPips * pip : ref - tpPips * pip,
  }
}

/**
 * When ATR (vola) is live, always map to desk SL/TP — never leave fixed 12/24
 * just because the row is WAIT / READY without a GO fill yet.
 */
export function deskRiskFromAtr(
  atrPips: number,
  refSl?: number,
): { sl: number; tp: number } {
  if (!(atrPips > 0)) {
    return { sl: SIMPLE.slPips, tp: SIMPLE.tpPips }
  }
  return atrRiskPips(atrPips, 'honmei', refSl ?? SIMPLE.slPips)
}

/** Score how actionable a Peak readout is right now. */
export function scoreDeskPick(
  sig: SimpleSignal,
  atrPips: number,
  minAtr = SIMPLE.minAtrPips,
  softAvoid = false,
): number {
  let s = sig.progress.leadingPct * 0.55
  if (sig.action === 'BUY' || sig.action === 'SELL') {
    s = 88 + sig.quality * 0.12
  } else if (sig.action === 'READY_BUY' || sig.action === 'READY_SELL') {
    s = 70 + sig.progress.leadingPct * 0.18
  }
  if (atrPips >= minAtr) s += Math.min(18, atrPips * 3)
  else s -= 25
  if (!sig.filtersOk) s *= 0.65
  if (sig.session == null && !SIMPLE.trade24h) s *= 0.85
  if (softAvoid) s *= 0.72
  return Math.round(Math.max(0, Math.min(120, s)) * 10) / 10
}

function emptyPickFields(pair: ReturnType<typeof getPair>) {
  return {
    mid: null as number | null,
    session: null as FxSession | null,
    sessionLabel: null as string | null,
    slPips: SIMPLE.slPips,
    tpPips: SIMPLE.tpPips,
    entryPrice: null as number | null,
    stopPrice: null as number | null,
    takeProfitPrice: null as number | null,
    grade: '—',
    label: pair.label,
  }
}

/**
 * Fetch M1 for each desk core pair, apply Peak filters, rank by pickScore.
 */
export async function rankDeskPicks(
  opts?: {
    ids?: readonly PairId[]
    disabledSessions?: FxSession[]
    policy?: PeakPolicy | null
  },
): Promise<DeskPickResult> {
  const ids = opts?.ids ?? DESK_CORE_IDS
  const disabled = opts?.disabledSessions ?? []
  const policy = opts?.policy ?? null
  const at = Math.floor(Date.now() / 1000)

  const softAvoid = new Set(policy?.softAvoidPairs ?? [])

  const settled = await Promise.all(
    ids.map(async (id) => {
      const pair = getPair(id)
      const base = emptyPickFields(pair)
      try {
        const live = await fetchLiveCandles(id, '1m')
        const window =
          live.candles.length > 220
            ? live.candles.slice(-220)
            : live.candles
        if (window.length < 60) {
          return {
            pairId: id,
            ...base,
            atrPips: 0,
            action: 'WAIT' as const,
            labelAction: 'WAIT',
            reason: '足不足',
            quality: 0,
            progressPct: 0,
            progressSide: null,
            filtersOk: false,
            pickScore: 0,
            bars: window.length,
            source: live.source,
            error: '足不足',
          } satisfies DeskPickRow
        }
        const atrPips =
          Math.round(lastAtrPips(id, window) * 100) / 100
        const sig = evaluateSimple(window, pair, disabled, policy)
        const pickScore = scoreDeskPick(
          sig,
          atrPips,
          SIMPLE.minAtrPips,
          softAvoid.has(id),
        )
        const lastBar = window[window.length - 1]
        const mid = lastBar?.close ?? null
        // Vola on → always recompute this pair's SL/TP from its own ATR.
        const risk = deskRiskFromAtr(atrPips, policy?.slPips ?? SIMPLE.slPips)
        const slPips = atrPips > 0 ? risk.sl : sig.slPips
        const tpPips = atrPips > 0 ? risk.tp : sig.tpPips
        const longBias =
          sig.action === 'BUY' ||
          sig.action === 'READY_BUY' ||
          sig.progress.leading === 'BUY' ||
          (sig.action !== 'SELL' &&
            sig.action !== 'READY_SELL' &&
            sig.progress.leading !== 'SELL')
        const refPx = sig.entryPrice ?? mid
        let stopPrice = sig.stopPrice
        let takeProfitPrice = sig.takeProfitPrice
        if (atrPips > 0 && refPx != null) {
          const lv = levelsFromRisk(id, refPx, slPips, tpPips, longBias)
          // Prefer live ATR distances even if signal had stale fixed levels.
          stopPrice = lv.stopPrice
          takeProfitPrice = lv.takeProfitPrice
        }
        return {
          pairId: id,
          label: pair.label,
          atrPips,
          action: sig.action,
          labelAction: sig.label,
          reason: sig.reason,
          quality: sig.quality,
          progressPct: sig.progress.leadingPct,
          progressSide: sig.progress.leading,
          filtersOk: sig.filtersOk,
          pickScore,
          bars: window.length,
          source: live.source,
          mid,
          session: sig.session,
          sessionLabel: sig.sessionLabel,
          slPips,
          tpPips,
          entryPrice: sig.entryPrice,
          stopPrice,
          takeProfitPrice,
          grade: sig.grade,
        } satisfies DeskPickRow
      } catch (e) {
        return {
          pairId: id,
          ...base,
          atrPips: 0,
          action: 'WAIT' as const,
          labelAction: 'WAIT',
          reason: e instanceof Error ? e.message : '取得失敗',
          quality: 0,
          progressPct: 0,
          progressSide: null,
          filtersOk: false,
          pickScore: 0,
          bars: 0,
          source: '—',
          error: e instanceof Error ? e.message : '取得失敗',
        } satisfies DeskPickRow
      }
    }),
  )

  const rows = [...settled].sort(
    (a, b) => b.pickScore - a.pickScore,
  ) as DeskPickRow[]
  const best =
    rows.find((r) => !r.error && r.atrPips >= SIMPLE.minAtrPips) ??
    rows.find((r) => !r.error) ??
    null

  return { rows, bestId: best?.pairId ?? null, at }
}
