/**
 * Desk FX strength ranking for the five core pairs.
 * Live entry remains USDJPY Donchian only — this board is watch context.
 */

import { atr } from './indicators'
import { fetchLiveCandles } from './liveRates'
import type { Candle } from './marketData'
import { getPair, type PairId } from './pairs'
import { DESK_CORE_IDS } from './deskCore'

export type DeskCcy = 'USD' | 'EUR' | 'JPY' | 'AUD' | 'GBP'

export const DESK_CCY_LABEL: Record<DeskCcy, string> = {
  USD: 'ドル',
  EUR: 'ユーロ',
  JPY: '円',
  AUD: '豪ドル',
  GBP: 'ポンド',
}

export interface DeskPairStrength {
  pairId: PairId
  label: string
  /** ATR-normalized momentum (higher = pair rising). */
  score: number
  chg15: number
  chg60: number
  atrPips: number
  mid: number | null
  bars: number
  source: string
  error?: string
}

export interface DeskCurrencyStrength {
  ccy: DeskCcy
  label: string
  score: number
}

export interface DeskStrengthResult {
  currencies: DeskCurrencyStrength[]
  pairs: DeskPairStrength[]
  at: number
}

function lastAtrPips(pairId: PairId, candles: Candle[]): number {
  const pair = getPair(pairId)
  const series = atr(candles, 14)
  if (!series.length) return 0
  return series[series.length - 1]!.value / pair.pip
}

function pipChange(candles: Candle[], lookback: number, pip: number): number {
  if (candles.length < lookback + 1 || pip <= 0) return 0
  const a = candles[candles.length - 1 - lookback]!.close
  const b = candles[candles.length - 1]!.close
  return (b - a) / pip
}

/** Score pair rise in ATR units (15m + 0.5×60m). */
export function scorePairMomentum(
  chg15: number,
  chg60: number,
  atrPips: number,
): number {
  const den = Math.max(atrPips, 1)
  const raw = chg15 / den + 0.5 * (chg60 / den)
  return Math.round(raw * 100) / 100
}

/**
 * Map desk pair moves into currency basket scores.
 * Rising USDJPY → USD+, JPY− (etc.).
 */
export function accumulateCurrencyScores(
  rows: readonly {
    pairId: PairId
    score: number
    error?: string
  }[],
): DeskCurrencyStrength[] {
  const bag: Record<DeskCcy, number> = {
    USD: 0,
    EUR: 0,
    JPY: 0,
    AUD: 0,
    GBP: 0,
  }
  const n: Record<DeskCcy, number> = {
    USD: 0,
    EUR: 0,
    JPY: 0,
    AUD: 0,
    GBP: 0,
  }

  for (const r of rows) {
    if (r.error) continue
    const s = r.score
    const add = (base: DeskCcy, quote: DeskCcy) => {
      bag[base] += s
      bag[quote] -= s
      n[base] += 1
      n[quote] += 1
    }
    switch (r.pairId) {
      case 'USDJPY':
        add('USD', 'JPY')
        break
      case 'EURUSD':
        add('EUR', 'USD')
        break
      case 'EURJPY':
        add('EUR', 'JPY')
        break
      case 'AUDJPY':
        add('AUD', 'JPY')
        break
      case 'GBPJPY':
        add('GBP', 'JPY')
        break
      default:
        break
    }
  }

  const out: DeskCurrencyStrength[] = (
    Object.keys(bag) as DeskCcy[]
  ).map((ccy) => ({
    ccy,
    label: DESK_CCY_LABEL[ccy],
    score:
      n[ccy] > 0
        ? Math.round((bag[ccy] / n[ccy]) * 100) / 100
        : 0,
  }))
  out.sort((a, b) => b.score - a.score)
  return out
}

export async function rankDeskStrength(
  opts?: { ids?: readonly PairId[] },
): Promise<DeskStrengthResult> {
  const ids = opts?.ids ?? DESK_CORE_IDS
  const at = Math.floor(Date.now() / 1000)

  const settled = await Promise.all(
    ids.map(async (id) => {
      const pair = getPair(id)
      try {
        const live = await fetchLiveCandles(id, '1m')
        const window =
          live.candles.length > 120
            ? live.candles.slice(-120)
            : live.candles
        if (window.length < 65) {
          return {
            pairId: id,
            label: pair.label,
            score: 0,
            chg15: 0,
            chg60: 0,
            atrPips: 0,
            mid: null,
            bars: window.length,
            source: live.source,
            error: '足不足',
          } satisfies DeskPairStrength
        }
        const atrPips = Math.round(lastAtrPips(id, window) * 100) / 100
        const chg15 = Math.round(pipChange(window, 15, pair.pip) * 10) / 10
        const chg60 = Math.round(pipChange(window, 60, pair.pip) * 10) / 10
        const score = scorePairMomentum(chg15, chg60, atrPips)
        const last = window[window.length - 1]
        return {
          pairId: id,
          label: pair.label,
          score,
          chg15,
          chg60,
          atrPips,
          mid: last?.close ?? null,
          bars: window.length,
          source: live.source,
        } satisfies DeskPairStrength
      } catch (e) {
        return {
          pairId: id,
          label: pair.label,
          score: 0,
          chg15: 0,
          chg60: 0,
          atrPips: 0,
          mid: null,
          bars: 0,
          source: '—',
          error: e instanceof Error ? e.message : '取得失敗',
        } satisfies DeskPairStrength
      }
    }),
  )

  const pairs = [...settled].sort((a, b) => b.score - a.score)
  const currencies = accumulateCurrencyScores(pairs)
  return { currencies, pairs, at }
}
