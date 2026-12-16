/**
 * KEHAI Peak Drive Heavy 50 — Peak edge, sized for 50枚 (1万通貨×50).
 *
 * Research (Dukascopy Aug–Oct 2026): raw Peak ~1.8/day EV+4.6 daily+8.2.
 * At 50枚 (≈¥5,000/p) that variance is too large. Locked Heavy path:
 *   Peak gates · cool20 · minATR1.6 · daily cap 12p (1R)
 *   No fixed daily count — Peak quality + cool + brain risk govern pace.
 *
 * Not a guarantee — losing days still happen. Design assumes fixed 50枚.
 */

import { newsBlackout, estimateSpreadPips } from './filters'
import {
  buildEntryProgress,
  type EntryProgress,
} from './entryProgress'
import type { Candle } from './marketData'
import {
  adx,
  atr,
  ema,
  rsi,
  sessionVwap,
  sslDirection,
  supertrendDirection,
  utBotTrail,
  wavetrend,
} from './indicators'
import type { PairMeta } from './pairs'
import {
  SESSION_PROFILES,
  detectFxSession,
  isFxWeekday,
  isInstrumentWindow,
  isNoonSignalWindow,
  sessionAwayFromEdge,
  type FxSession,
} from './apex'
import type { PeakPolicy } from './traderBrain'
import { getDeskPairProfile } from './deskPairProfiles'

export type EntryTrack = 'honmei' | 'day' | 'lab'

export const SIMPLE = {
  name: 'KEHAI Peak Drive Heavy 50',
  stack: '50枚固定 · 平日24h · Peak選別',
  sources: [
    'UT Bot Alerts — TradingView (QuantNomad / HPotter)',
    'SSL Channel — TradingView classic',
    'ADX(14)+DI · WaveTrend · RSI(14) · HTFオフ',
    '50枚 · 平日24h · cool20 · 日次−12p(1R) · 本数制限なし',
  ],
  /** Fixed operator size — logic is built around this, not the other way. */
  lots: 50,
  /** ¥ per pip at `lots` when 1枚 = 1万通貨 on USDJPY. */
  yenPerPip: 5000,
  slPips: 12,
  tpPips: 24,
  /** Hard ceiling: one trade must never book worse than −SL max (ATR clamp). */
  maxLossPips: 16,
  /** Stop new entries after this much net loss today (JST). Starts at 1R Peak. */
  dailyLossCapPips: 12,
  /**
   * Exit boost (verified vs Peak 12/24 h90):
   * Aug–Oct daily 8.17 · YTD 1.51 · Nov −3.59 (was −6.0).
   * After +beTriggerPips favor, raise SL to entry+beLockPips.
   */
  beTriggerPips: 12,
  beLockPips: 2,
  /**
   * Desk risk: ATR-scaled around USDJPY Peak lock (ATR≈2.0 → SL12/TP24).
   * Other pairs differ in vol — fixed 12/24 is not universal (see desk_risk_verify).
   */
  useFixedRisk: false,
  /** refSl / refAtr → slAtrMult (12/2=6). */
  slAtrMult: 6.0,
  slMin: 8,
  slMax: 16,
  tpRr: 2.0,
  tpMin: 16,
  tpMax: 32,
  /** Peak reference: ATR 2.0p → SL12. */
  riskRefAtr: 2.0,
  daySlAtrMult: 1.0,
  daySlMin: 12,
  daySlMax: 12,
  dayTpRr: 2.0,
  dayTpMin: 24,
  dayTpMax: 24,
  maxHoldBars: 75,
  dayMaxHoldBars: 75,
  /** Longer cool — fewer clustered fills at 50枚. */
  entryCooldownBars: 20,
  readyPips: 2,
  adxMin: 24,
  adxPrime: 28,
  dayAdxMin: 24,
  dayAdxOff: 28,
  pulseEnabled: false,
  adxPulse: 99,
  adxPulseOff: 99,
  /** Drive: drop HTF only; keep WT+DI+RSI (HTF-on heavy paths lost edge). */
  requireHtf: false,
  requireWt: true,
  requireDi: true,
  requireRsi: true,
  honmeiSize: 1,
  daySize: 1,
  wtAgainstAbs: 55,
  /** Skip dead tape — 50枚 needs travel. */
  minAtrPips: 1.6,
  /**
   * Flat weekday book: no noon-only ADX floor, no session kill-switch.
   * Weekends still off (FX closed).
   */
  trade24h: true,
  sessionEdgeMin: 0,
  htfSslLen: 50,
  stPeriod: 10,
  stMult: 3,
  rsiLongLo: 40,
  rsiLongHi: 65,
  rsiShortLo: 35,
  rsiShortHi: 60,
  pip: 0.01,
  /** Baseline Peak for comparison (HTF on · SL10/TP20 · hold60). */
  baseline: {
    tradesPerDay: 1.6,
    winRate: 55.6,
    evPips: 3.81,
    netPips: 206,
    dailyPips: 6.06,
  },
  /** Legacy full Peak (pre-Heavy subsample). */
  peakFull: {
    period: '2026-08〜10 Dukascopy · USDJPY · BE出口',
    tradesPerDay: 1.8,
    winRate: 60.0,
    evPips: 4.6,
    netPips: 367.6,
    dailyPips: 8.17,
  },
  /** Locked Heavy 50 path (Peak · cool20 · no day-count throttle). */
  verified: {
    period: '2026-08〜10 Dukascopy · Heavy50',
    tradesPerDay: 1.8,
    winRate: 51.9,
    evPips: 2.51,
    netPips: 203.4,
    dailyPips: 4.42,
    lots: 50,
    yenPerPip: 5000,
    yenDailyApprox: 22_000,
  },
  hunter: {
    pairs: 1,
    tradesPerDay: 1.8,
    dailyPipsTarget: 8,
    dailyPipsExpected: 4.4,
    note: 'Heavy 50 · cool20 · 日次−12p · 本数制限なし',
  },
  dayDesk: {
    tradesPerDay: 1.8,
    honmeiPerDay: 1.8,
    dayPerDay: 0,
    weightedNetPips: 203.4,
    note: 'Heavy 50 · Peak品質 · 円建て1R停止',
  },
} as const

/** Yen risk helpers for the locked 50-lot desk. */
export function pipsToYen(pips: number, lots = SIMPLE.lots): number {
  const per = (SIMPLE.yenPerPip / SIMPLE.lots) * lots
  return Math.round(pips * per)
}

export function yenToPips(yen: number, lots = SIMPLE.lots): number {
  const per = (SIMPLE.yenPerPip / SIMPLE.lots) * lots
  if (!(per > 0)) return 0
  return Math.round((yen / per) * 10) / 10
}

/**
 * Map live M1 ATR → SL/TP. USDJPY Peak lock is the reference
 * (ATR 2.0 → 12/24). Higher-vola crosses widen; quiet EURUSD tightens.
 */
export function adaptRiskFromAtr(
  atrPips: number,
  opts?: {
    refAtr?: number
    refSl?: number
    slMin?: number
    slMax?: number
    tpRr?: number
  },
): { sl: number; tp: number } {
  const refAtr = opts?.refAtr ?? SIMPLE.riskRefAtr ?? 2.0
  const refSl = opts?.refSl ?? SIMPLE.slPips
  const slMin = opts?.slMin ?? SIMPLE.slMin
  const slMax = opts?.slMax ?? SIMPLE.slMax
  const tpRr = opts?.tpRr ?? SIMPLE.tpRr
  if (!(atrPips > 0) || !(refAtr > 0)) {
    return { sl: refSl, tp: Math.round(refSl * tpRr) }
  }
  const raw = refSl * (atrPips / refAtr)
  const sl = Math.round(Math.max(slMin, Math.min(slMax, raw)))
  const tp = Math.round(
    Math.max(SIMPLE.tpMin, Math.min(SIMPLE.tpMax, sl * tpRr)),
  )
  return { sl, tp }
}

export function atrRiskPips(
  atrPips: number,
  _track: EntryTrack = 'honmei',
  refSl?: number,
  fixed?: { sl: number; tp: number } | null,
): { sl: number; tp: number } {
  if (fixed && fixed.sl > 0 && fixed.tp > 0) return fixed
  if (SIMPLE.useFixedRisk) {
    return { sl: SIMPLE.slPips, tp: SIMPLE.tpPips }
  }
  return adaptRiskFromAtr(atrPips, { refSl: refSl ?? SIMPLE.slPips })
}

export type SimpleAction = 'BUY' | 'SELL' | 'READY_BUY' | 'READY_SELL' | 'WAIT'
export type QualityGrade = 'S' | 'A' | 'B' | 'C' | '—'

export interface IndicatorLayer {
  id: string
  name: string
  bias: 'bull' | 'bear' | 'neutral'
  ok: boolean
  detail: string
}

export interface SimpleSignal {
  action: SimpleAction
  label: string
  session: FxSession | null
  sessionLabel: string | null
  reason: string
  spreadPips: number
  stopDistance: number
  takeProfitDistance: number
  slPips: number
  tpPips: number
  utFlip: boolean
  sslSide: 'buy' | 'sell' | 'flat'
  filtersOk: boolean
  trailDistancePips: number | null
  trailPrice: number | null
  entryPrice: number | null
  stopPrice: number | null
  takeProfitPrice: number | null
  readySide: 'BUY' | 'SELL' | null
  grade: QualityGrade
  quality: number
  prime: boolean
  track: EntryTrack | null
  sizeHint: number
  layers: IndicatorLayer[]
  /** Gate progress toward BUY/SELL — 100% only when Peak would enter. */
  progress: EntryProgress
  utKey: number
  utAtr: number
  sslLen: number
  /** Lab hold flatten deadline (unix sec). Null when not in a timed hold. */
  holdExitBy: number | null
  /** Lab max hold minutes (e.g. 30). */
  holdMin: number | null
}

function last<T>(arr: T[]): T | undefined {
  return arr[arr.length - 1]
}

function gradeFromQuality(q: number, hasEntry: boolean): QualityGrade {
  if (!hasEntry) return '—'
  if (q >= 88) return 'S'
  if (q >= 72) return 'A'
  if (q >= 55) return 'B'
  return 'C'
}

export function evaluateSimple(
  candles: Candle[],
  pair?: PairMeta,
  disabledSessions: FxSession[] = [],
  policy?: PeakPolicy | null,
): SimpleSignal {
  const pip = pair?.pip ?? SIMPLE.pip
  const cur = last(candles)
  const price = cur?.close ?? 0
  const t = cur?.time ?? 0
  const desk = getDeskPairProfile(pair?.id)
  const cfg = {
    adxMin: desk?.adxMin ?? policy?.adxMin ?? SIMPLE.adxMin,
    adxPrime: desk?.adxPrime ?? policy?.adxPrime ?? SIMPLE.adxPrime,
    minAtrPips: desk?.minAtrPips ?? policy?.minAtrPips ?? SIMPLE.minAtrPips,
    requireDi: desk?.requireDi ?? policy?.requireDi ?? SIMPLE.requireDi,
    requireWt: desk?.requireWt ?? policy?.requireWt ?? SIMPLE.requireWt,
    requireRsi: desk?.requireRsi ?? policy?.requireRsi ?? SIMPLE.requireRsi,
    requireHtf: desk?.requireHtf ?? SIMPLE.requireHtf,
    slPips: desk?.slPips ?? policy?.slPips ?? SIMPLE.slPips,
    tpPips: desk?.tpPips ?? policy?.tpPips ?? SIMPLE.tpPips,
    useFixedRisk: desk?.useFixedRisk ?? SIMPLE.useFixedRisk,
    paused: policy?.paused ?? false,
    pauseReason: policy?.pauseReason ?? null,
  }

  const empty = (
    partial: Partial<SimpleSignal> &
      Pick<SimpleSignal, 'action' | 'label' | 'reason'>,
  ): SimpleSignal => ({
    session: null,
    sessionLabel: null,
    spreadPips: 0,
    stopDistance: cfg.slPips * pip,
    takeProfitDistance: cfg.tpPips * pip,
    slPips: cfg.slPips,
    tpPips: cfg.tpPips,
    utFlip: false,
    sslSide: 'flat',
    filtersOk: false,
    trailDistancePips: null,
    trailPrice: null,
    entryPrice: null,
    stopPrice: null,
    takeProfitPrice: null,
    readySide: null,
    grade: '—',
    quality: 0,
    prime: false,
    track: null,
    sizeHint: SIMPLE.honmeiSize,
    layers: [],
    progress: buildEntryProgress({
      filtersOk: false,
      windowOk: false,
      newsOk: false,
      spreadOk: false,
      edgeOk: false,
      atrFloorOk: false,
      sslLong: false,
      sslShort: false,
      adxOk: false,
      diLong: false,
      diShort: false,
      wtAgreeLong: false,
      wtAgreeShort: false,
      rsiLongOk: false,
      rsiShortOk: false,
      htfLong: false,
      htfShort: false,
      nearTrail: false,
      utFlipLong: false,
      utFlipShort: false,
      requireDi: cfg.requireDi,
      requireWt: cfg.requireWt,
      requireRsi: cfg.requireRsi,
      requireHtf: cfg.requireHtf,
    }),
    utKey: 2,
    utAtr: 7,
    sslLen: 10,
    holdExitBy: null,
    holdMin: null,
    ...partial,
  })

  const fxSession = !pair || pair.kind === 'fx' ? detectFxSession(t) : null
  if (cfg.paused) {
    return empty({
      action: 'WAIT',
      label: 'WAIT',
      session: fxSession,
      sessionLabel: fxSession
        ? SESSION_PROFILES[fxSession].labelJa
        : null,
      reason: cfg.pauseReason ?? 'トレーダー脳: 休場学習中',
    })
  }
  if (
    !SIMPLE.trade24h &&
    fxSession &&
    disabledSessions.includes(fxSession)
  ) {
    return empty({
      action: 'WAIT',
      label: 'WAIT',
      session: fxSession,
      sessionLabel: `${SESSION_PROFILES[fxSession].labelJa}（停止中）`,
      reason: '弱い帯として停止中',
    })
  }

  const profile = fxSession
    ? SESSION_PROFILES[fxSession]
    : pair?.kind === 'fx' || !pair
      ? SESSION_PROFILES.tokyo
      : null
  const noonOk =
    !pair || pair.kind === 'fx'
      ? SIMPLE.trade24h
        ? isFxWeekday(t)
        : isNoonSignalWindow(t)
      : true

  const utKey = profile?.utKey ?? 2
  const utAtr = profile?.utAtr ?? 7
  const sslLen = profile?.sslLen ?? 10
  const requireVwap = profile?.requireVwap ?? false
  const requireEma = profile?.requireEma ?? false
  const maxSpread = profile?.maxSpread ?? 0.45

  const atrVal = last(atr(candles, 14))?.value ?? 0
  const atrPips = atrVal > 0 ? atrVal / pip : 0
  const spreadPips =
    pair && pair.kind !== 'fx'
      ? Math.min(maxSpread, 0.4)
      : estimateSpreadPips(t, atrPips || undefined, pair?.id ?? 'USDJPY')
  // Allow the assumed GMO principal for this pair (AUDJPY 0.5 etc.).
  const spreadCap = Math.max(maxSpread, spreadPips)

  const news = pair?.kind === 'fx' ? newsBlackout(t) : null
  const windowOk =
    pair && pair.kind !== 'fx'
      ? isInstrumentWindow(t, pair)
      : isFxWeekday(t)

  const { direction: utSeries, trail: trailSeries } = utBotTrail(
    candles,
    utKey,
    utAtr,
  )
  const ut = last(utSeries)
  const utPrev = utSeries.length >= 2 ? utSeries[utSeries.length - 2] : undefined
  const trail = last(trailSeries)
  const ssl = last(sslDirection(candles, sslLen))
  const htfSsl = last(sslDirection(candles, SIMPLE.htfSslLen))
  const stSeries = supertrendDirection(
    candles,
    SIMPLE.stPeriod,
    SIMPLE.stMult,
  )
  const stDir = last(stSeries)
  const vwap = last(sessionVwap(candles))
  const ema21 = last(ema(candles, 21))
  const ema55 = last(ema(candles, 55))
  const adxVal = last(adx(candles, 14))
  const rsiVal = last(rsi(candles, 14))
  const { wt1, wt2 } = wavetrend(candles, 10, 21)
  const w1 = last(wt1)
  const w2 = last(wt2)

  const utFlipLong = !!(ut && utPrev && ut.value > 0 && utPrev.value <= 0)
  const utFlipShort = !!(ut && utPrev && ut.value < 0 && utPrev.value >= 0)
  const sslLong = !!ssl && ssl.value > 0
  const sslShort = !!ssl && ssl.value < 0
  const htfLong = !!htfSsl && htfSsl.value > 0
  const htfShort = !!htfSsl && htfSsl.value < 0
  const stLong = !!stDir && stDir.value > 0
  const stShort = !!stDir && stDir.value < 0
  const emaLong =
    !requireEma || (!!ema21 && !!ema55 && ema21.value > ema55.value)
  const emaShort =
    !requireEma || (!!ema21 && !!ema55 && ema21.value < ema55.value)

  let confirmLong = sslLong && emaLong
  let confirmShort = sslShort && emaShort
  if (requireVwap && vwap) {
    confirmLong = confirmLong && price >= vwap.value
    confirmShort = confirmShort && price <= vwap.value
  }

  const newsOk = !news
  const spreadOk = spreadPips <= spreadCap
  const edgeOk = sessionAwayFromEdge(t, SIMPLE.sessionEdgeMin, fxSession)
  const atrFloorOk = atrPips <= 0 || atrPips >= cfg.minAtrPips
  const filtersOk = windowOk && newsOk && spreadOk && edgeOk && atrFloorOk

  const adxFloor = noonOk ? cfg.adxMin : cfg.adxPrime
  const adxOk = !!adxVal && adxVal.adx >= adxFloor
  const adxStrong = !!adxVal && adxVal.adx >= cfg.adxPrime
  const diLong = !!adxVal && adxVal.plusDi > adxVal.minusDi
  const diShort = !!adxVal && adxVal.minusDi > adxVal.plusDi
  const wtAgreeLong = !!(w1 && w2 && w1.value > w2.value)
  const wtAgreeShort = !!(w1 && w2 && w1.value < w2.value)
  const rsiLongOk =
    !!rsiVal &&
    rsiVal.value >= SIMPLE.rsiLongLo &&
    rsiVal.value <= SIMPLE.rsiLongHi
  const rsiShortOk =
    !!rsiVal &&
    rsiVal.value >= SIMPLE.rsiShortLo &&
    rsiVal.value <= SIMPLE.rsiShortHi

  let buy = utFlipLong && confirmLong
  let sell = utFlipShort && confirmShort
  let qualityBlock: string | null = null
  let track: EntryTrack | null = null

  if ((buy || sell) && !edgeOk) {
    qualityBlock = 'セッション端（見送り）'
    buy = false
    sell = false
  } else if ((buy || sell) && !atrFloorOk) {
    qualityBlock = `ATR薄い ${atrPips.toFixed(1)}p`
    buy = false
    sell = false
  } else if ((buy || sell) && !adxOk) {
    qualityBlock = `ADX弱い ${adxVal?.adx.toFixed(0) ?? '—'}（要≥${adxFloor}）`
    buy = false
    sell = false
  } else if (cfg.requireHtf && buy && !htfLong) {
    qualityBlock = '上位SSL不一致'
    buy = false
  } else if (cfg.requireHtf && sell && !htfShort) {
    qualityBlock = '上位SSL不一致'
    sell = false
  } else if (cfg.requireDi && buy && !diLong) {
    qualityBlock = 'DI方向不一致'
    buy = false
  } else if (cfg.requireDi && sell && !diShort) {
    qualityBlock = 'DI方向不一致'
    sell = false
  } else if (cfg.requireWt && buy && !wtAgreeLong) {
    qualityBlock = 'WaveTrend不一致'
    buy = false
  } else if (cfg.requireWt && sell && !wtAgreeShort) {
    qualityBlock = 'WaveTrend不一致'
    sell = false
  } else if (cfg.requireRsi && buy && !rsiLongOk) {
    qualityBlock = `RSI追撃回避 ${rsiVal?.value.toFixed(0) ?? '—'}`
    buy = false
  } else if (cfg.requireRsi && sell && !rsiShortOk) {
    qualityBlock = `RSI追撃回避 ${rsiVal?.value.toFixed(0) ?? '—'}`
    sell = false
  }

  if (buy || sell) track = 'honmei'

  const trailDistancePips =
    trail && Number.isFinite(trail.value)
      ? Math.abs(price - trail.value) / pip
      : null
  const nearTrail =
    trailDistancePips != null && trailDistancePips <= SIMPLE.readyPips
  const peakLongReady =
    confirmLong &&
    (!cfg.requireHtf || htfLong) &&
    (!cfg.requireDi || diLong) &&
    (!cfg.requireWt || wtAgreeLong) &&
    (!cfg.requireRsi || rsiLongOk) &&
    adxOk
  const peakShortReady =
    confirmShort &&
    (!cfg.requireHtf || htfShort) &&
    (!cfg.requireDi || diShort) &&
    (!cfg.requireWt || wtAgreeShort) &&
    (!cfg.requireRsi || rsiShortOk) &&
    adxOk
  const readyBuy =
    filtersOk && !buy && !sell && !!ut && ut.value < 0 && nearTrail && peakLongReady
  const readySell =
    filtersOk &&
    !buy &&
    !sell &&
    !!ut &&
    ut.value > 0 &&
    nearTrail &&
    peakShortReady

  let action: SimpleAction = 'WAIT'
  if (filtersOk && buy) action = 'BUY'
  else if (filtersOk && sell) action = 'SELL'
  else if (readyBuy) action = 'READY_BUY'
  else if (readySell) action = 'READY_SELL'

  let quality = 0
  if (windowOk) quality += 8
  if (newsOk) quality += 4
  if (spreadOk) quality += 4
  if (atrFloorOk) quality += 6
  if (sslLong || sslShort) quality += 8
  if (htfLong || htfShort) quality += 8
  if (stLong || stShort) quality += 6
  if (ut) quality += 6
  if (utFlipLong || utFlipShort) quality += 12
  if (adxOk) quality += 10
  if (adxStrong) quality += 4
  if (diLong || diShort) quality += 8
  if (wtAgreeLong || wtAgreeShort) quality += 8
  if (rsiLongOk || rsiShortOk) quality += 8
  if (noonOk) quality += 4
  else quality += 6
  quality = Math.max(0, Math.min(100, Math.round(quality)))

  const hasEntry = action === 'BUY' || action === 'SELL'
  const prime = hasEntry
  let grade = gradeFromQuality(quality, hasEntry || action.startsWith('READY'))
  if (hasEntry && (grade === 'B' || grade === 'C')) grade = 'A'
  if (prime && quality >= 86) grade = 'S'

  const layers: IndicatorLayer[] = [
    {
      id: 'hunter',
      name: 'Drive',
      bias: hasEntry ? 'bull' : 'neutral',
      ok: hasEntry || readyBuy || readySell,
      detail: hasEntry
        ? `Peak · SL${cfg.slPips}/TP${cfg.tpPips}${desk ? ` · ${desk.note}` : ''}`
        : readyBuy || readySell
          ? 'READY'
          : desk
            ? desk.note
            : `単ペア約${SIMPLE.verified.tradesPerDay}回/日 · 日次約+${SIMPLE.verified.dailyPips}p`,
    },
    {
      id: 'ut',
      name: `UT ${utKey}/${utAtr}`,
      bias: ut ? (ut.value > 0 ? 'bull' : 'bear') : 'neutral',
      ok: !!(utFlipLong || utFlipShort || nearTrail),
      detail: utFlipLong
        ? '買いフリップ'
        : utFlipShort
          ? '売りフリップ'
          : ut
            ? ut.value > 0
              ? '上昇トレイル'
              : '下降トレイル'
            : '未計算',
    },
    {
      id: 'ssl',
      name: `SSL(${sslLen})`,
      bias: sslLong ? 'bull' : sslShort ? 'bear' : 'neutral',
      ok: sslLong || sslShort,
      detail: sslLong ? '買い側' : sslShort ? '売り側' : 'フラット',
    },
    {
      id: 'htf',
      name: `SSL(${SIMPLE.htfSslLen})`,
      bias: htfLong ? 'bull' : htfShort ? 'bear' : 'neutral',
      ok: htfLong || htfShort,
      detail: htfLong ? '上位買い' : htfShort ? '上位売り' : 'フラット',
    },
    {
      id: 'adx',
      name: 'ADX(14)',
      bias: adxOk
        ? adxVal!.plusDi > adxVal!.minusDi
          ? 'bull'
          : 'bear'
        : 'neutral',
      ok: adxOk,
      detail: adxVal
        ? `${adxVal.adx.toFixed(0)}${adxOk ? ' OK' : ` <${adxFloor}`}`
        : '未計算',
    },
    {
      id: 'wt',
      name: 'WaveTrend',
      bias: wtAgreeLong ? 'bull' : wtAgreeShort ? 'bear' : 'neutral',
      ok: wtAgreeLong || wtAgreeShort,
      detail:
        w1 && w2 ? `${w1.value.toFixed(0)}/${w2.value.toFixed(0)}` : '未計算',
    },
    {
      id: 'rsi',
      name: 'RSI(14)',
      bias:
        rsiVal && rsiVal.value >= 55
          ? 'bull'
          : rsiVal && rsiVal.value <= 45
            ? 'bear'
            : 'neutral',
      ok: rsiLongOk || rsiShortOk,
      detail: rsiVal ? rsiVal.value.toFixed(0) : '未計算',
    },
  ]

  const sessionOut: FxSession | null =
    fxSession ??
    (isFxWeekday(t) && (!pair || pair.kind === 'fx') ? 'tokyo' : null)
  const sessionLabel = SIMPLE.trade24h
    ? isFxWeekday(t)
      ? '24時間（平日）'
      : null
    : noonOk
      ? '通常枠（12:00–0:00 日本時間）'
      : fxSession
        ? `${SESSION_PROFILES[fxSession].labelJa} · 推奨のみ`
        : sessionOut
          ? '推奨枠 (平日いつでも)'
          : null

  const digits = pair?.digits ?? 3
  const trailPrice =
    trail && Number.isFinite(trail.value) ? trail.value : null
  // Desk pair profiles lock fixed SL/TP; USDJPY stays ATR-adaptive around Peak.
  const risk = atrRiskPips(
    atrPips,
    'honmei',
    cfg.slPips,
    cfg.useFixedRisk ? { sl: cfg.slPips, tp: cfg.tpPips } : null,
  )

  let entryPrice: number | null = null
  if (action === 'READY_BUY' || action === 'READY_SELL') entryPrice = trailPrice
  else if (action === 'BUY' || action === 'SELL') entryPrice = price

  let stopPrice: number | null = null
  let takeProfitPrice: number | null = null
  if (entryPrice != null) {
    const longSide = action === 'BUY' || action === 'READY_BUY'
    stopPrice = longSide
      ? entryPrice - risk.sl * pip
      : entryPrice + risk.sl * pip
    takeProfitPrice = longSide
      ? entryPrice + risk.tp * pip
      : entryPrice - risk.tp * pip
  }

  const fmt = (n: number | null) =>
    n != null && Number.isFinite(n) ? n.toFixed(digits) : null
  const entryTxt = fmt(entryPrice)

  let reason = '待機'
  const slTxt = fmt(stopPrice)
  const tpTxt = fmt(takeProfitPrice)
  if (action === 'BUY')
    reason =
      entryTxt && slTxt && tpTxt
        ? `Peak買い · 建値${entryTxt} · 損切${slTxt}(−${risk.sl}p) · 利確${tpTxt}(+${risk.tp}p)`
        : `Peak買い · SL${risk.sl}/TP${risk.tp}${entryTxt ? ` · ${entryTxt}` : ''}`
  else if (action === 'SELL')
    reason =
      entryTxt && slTxt && tpTxt
        ? `Peak売り · 建値${entryTxt} · 損切${slTxt}(−${risk.sl}p) · 利確${tpTxt}(+${risk.tp}p)`
        : `Peak売り · SL${risk.sl}/TP${risk.tp}${entryTxt ? ` · ${entryTxt}` : ''}`
  else if (action === 'READY_BUY')
    reason = entryTxt
      ? `準備・買い · ${entryTxt}（あと${trailDistancePips?.toFixed(1) ?? '—'}p）`
      : `準備・買い · UTまで${trailDistancePips?.toFixed(1) ?? '—'}p`
  else if (action === 'READY_SELL')
    reason = entryTxt
      ? `準備・売り · ${entryTxt}（あと${trailDistancePips?.toFixed(1) ?? '—'}p）`
      : `準備・売り · UTまで${trailDistancePips?.toFixed(1) ?? '—'}p`
  else if (!windowOk) reason = 'セッション外'
  else if (!newsOk) reason = `ニュース回避 (${news!.label})`
  else if (!spreadOk) reason = 'スプレッド拡大'
  else if (qualityBlock) reason = qualityBlock
  else if (!(utFlipLong || utFlipShort)) reason = 'UTフリップ待ち'
  else reason = '確認待ち'

  const label =
    action === 'BUY'
      ? '買い'
      : action === 'SELL'
        ? '売り'
        : action === 'READY_BUY'
          ? '準備↑'
          : action === 'READY_SELL'
            ? '準備↓'
            : '待機'

  const progress = buildEntryProgress({
    filtersOk,
    windowOk,
    newsOk,
    spreadOk,
    edgeOk,
    atrFloorOk,
    sslLong,
    sslShort,
    adxOk,
    diLong,
    diShort,
    wtAgreeLong,
    wtAgreeShort,
    rsiLongOk,
    rsiShortOk,
    htfLong,
    htfShort,
    nearTrail,
    utFlipLong,
    utFlipShort,
    requireDi: cfg.requireDi,
    requireWt: cfg.requireWt,
    requireRsi: cfg.requireRsi,
    requireHtf: cfg.requireHtf,
  })

  return {
    action,
    label,
    session: sessionOut,
    sessionLabel,
    reason,
    spreadPips,
    stopDistance: risk.sl * pip,
    takeProfitDistance: risk.tp * pip,
    slPips: risk.sl,
    tpPips: risk.tp,
    utFlip: utFlipLong || utFlipShort,
    sslSide: sslLong ? 'buy' : sslShort ? 'sell' : 'flat',
    filtersOk,
    trailDistancePips,
    trailPrice,
    entryPrice,
    stopPrice,
    takeProfitPrice,
    readySide: readyBuy ? 'BUY' : readySell ? 'SELL' : null,
    grade,
    quality,
    prime,
    track: hasEntry ? track : null,
    sizeHint: SIMPLE.honmeiSize,
    layers,
    progress,
    utKey,
    utAtr,
    sslLen,
    holdExitBy: null,
    holdMin: null,
  }
}
