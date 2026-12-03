/**
 * Stage-B refine: wider exits + filter-drop variants around stage-A winners.
 * Scoring identical to search_desk5_robust.ts (train 22-24, holdout 25-26).
 * Run: npx --yes tsx scripts/search_desk5_refine.ts
 * Out: backtest/out/desk5_refine_search.json
 *
 * For speed this imports the engine pieces by importing the search module's
 * logic is not possible (it runs on import), so engine is duplicated here
 * intentionally (same mirroring rules as signalHistory/histTrades).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'fs'
import type { Candle } from '../src/lib/marketData.ts'
import { getPair, type PairId } from '../src/lib/pairs.ts'
import {
  SESSION_PROFILES,
  detectFxSession,
  isFxWeekday,
  sessionAwayFromEdge,
  type FxSession,
} from '../src/lib/apex.ts'
import { newsBlackout, deskBoardSpreadPips } from '../src/lib/filters.ts'
import {
  adx,
  atr,
  ema,
  rsi,
  sessionVwap,
  sslDirection,
  utBotTrail,
  wavetrend,
} from '../src/lib/indicators.ts'

const PAIRS: PairId[] = ['USDJPY', 'EURJPY', 'EURUSD', 'AUDJPY', 'GBPJPY']
const YEARS = [2022, 2023, 2024, 2025, 2026]
const SIM_SPREAD = 0.2
const DIR = 'backtest/data/duka_desk5'

interface GateCfg { adxMin: number; minAtrPips: number; cool: number; htf: boolean; wt: boolean; di: boolean; rsi: boolean }
interface ExitCfg { sl: number; tp: number; hold: number; beTrig: number; beLock: number }
interface Signal { idx: number; time: number; side: 'BUY' | 'SELL'; grade: string; session: FxSession | null }

function loadYear(pairId: PairId, year: number): Candle[] {
  const by = new Map<number, Candle>()
  if (existsSync(DIR)) {
    for (const name of readdirSync(DIR)) {
      if (name.startsWith(`${pairId}_m1_${year}`) && name.endsWith('.json')) {
        const j = JSON.parse(readFileSync(`${DIR}/${name}`, 'utf8'))
        const arr = Array.isArray(j) ? j : j.candles
        for (const c of arr) {
          by.set(c.time, { time: c.time, open: +c.open, high: +c.high, low: +c.low, close: +c.close, volume: +(c.volume ?? 0) })
        }
      }
    }
  }
  return [...by.values()].sort((a, b) => a.time - b.time)
}

interface YearData {
  candles: Candle[]
  ut: Record<string, Float64Array>
  ssl: Record<number, Float64Array>
  vwap: Float64Array
  ema21: Float64Array
  ema55: Float64Array
  adx: Float64Array
  adxPdi: Float64Array
  adxMdi: Float64Array
  atrPips: Float64Array
  rsi: Float64Array
  wt1: Float64Array
  wt2: Float64Array
  htf: Float64Array
  session: (FxSession | null)[]
  news: boolean[]
}

function buildYear(candles: Candle[], pip: number): YearData {
  const n = candles.length
  const ut: Record<string, Float64Array> = {}
  const ssl: Record<number, Float64Array> = {}
  const profiles = [SESSION_PROFILES.tokyo, SESSION_PROFILES.london, SESSION_PROFILES.ny]
  for (const p of profiles) {
    const key = `${p.utKey}/${p.utAtr}`
    if (!ut[key]) {
      const { direction } = utBotTrail(candles, p.utKey, p.utAtr)
      const m = new Map(direction.map((d) => [d.time, d.value]))
      const a = new Float64Array(n)
      for (let i = 0; i < n; i++) a[i] = m.get(candles[i]!.time) ?? NaN
      ut[key] = a
    }
    if (!ssl[p.sslLen]) {
      const m = new Map(sslDirection(candles, p.sslLen).map((d) => [d.time, d.value]))
      const a = new Float64Array(n)
      for (let i = 0; i < n; i++) a[i] = m.get(candles[i]!.time) ?? NaN
      ssl[p.sslLen] = a
    }
  }
  const htfM = new Map(sslDirection(candles, 50).map((d) => [d.time, d.value]))
  const htf = new Float64Array(n)
  const vwapM = new Map(sessionVwap(candles).map((d) => [d.time, d.value]))
  const vwap = new Float64Array(n)
  const e21M = new Map(ema(candles, 21).map((d) => [d.time, d.value]))
  const ema21 = new Float64Array(n)
  const e55M = new Map(ema(candles, 55).map((d) => [d.time, d.value]))
  const ema55 = new Float64Array(n)
  const adxM = new Map(adx(candles, 14).map((d) => [d.time, d]))
  const adxA = new Float64Array(n); const adxPA = new Float64Array(n); const adxMA = new Float64Array(n)
  const atrM = new Map(atr(candles, 14).map((d) => [d.time, d.value]))
  const atrA = new Float64Array(n)
  const rsiM = new Map(rsi(candles, 14).map((d) => [d.time, d.value]))
  const rsiA = new Float64Array(n)
  const { wt1, wt2 } = wavetrend(candles, 10, 21)
  const w1M = new Map(wt1.map((d) => [d.time, d.value])); const w2M = new Map(wt2.map((d) => [d.time, d.value]))
  const wt1A = new Float64Array(n); const wt2A = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const t = candles[i]!.time
    htf[i] = htfM.get(t) ?? NaN
    vwap[i] = vwapM.get(t) ?? NaN
    ema21[i] = e21M.get(t) ?? NaN
    ema55[i] = e55M.get(t) ?? NaN
    const a = adxM.get(t)
    adxA[i] = a ? a.adx : NaN; adxPA[i] = a ? a.plusDi : NaN; adxMA[i] = a ? a.minusDi : NaN
    atrA[i] = (atrM.get(t) ?? 0) / pip
    rsiA[i] = rsiM.get(t) ?? NaN
    wt1A[i] = w1M.get(t) ?? NaN; wt2A[i] = w2M.get(t) ?? NaN
  }
  const session: (FxSession | null)[] = new Array(n)
  const news: boolean[] = new Array(n)
  for (let i = 0; i < n; i++) {
    session[i] = detectFxSession(candles[i]!.time)
    news[i] = newsBlackout(candles[i]!.time) != null
  }
  return { candles, ut, ssl, vwap, ema21, ema55, adx: adxA, adxPdi: adxPA, adxMdi: adxMA, atrPips: atrA, rsi: rsiA, wt1: wt1A, wt2: wt2A, htf, session, news }
}

function genSignals(yd: YearData, gate: GateCfg, allow: Set<FxSession | 'off'> | null): Signal[] {
  const { candles } = yd
  const out: Signal[] = []
  const fromIdx = Math.min(200, candles.length - 1)
  let lastIdx = -9999
  for (let i = 1; i < candles.length; i++) {
    if (i - lastIdx < gate.cool) continue
    const c = candles[i]!
    if (i < fromIdx) continue
    const fx = yd.session[i] ?? null
    if (allow) {
      const key = fx ?? 'off'
      if (!allow.has(key)) continue
    }
    if (!isFxWeekday(c.time)) continue
    if (yd.news[i]) continue
    if (!sessionAwayFromEdge(c.time, 0, fx)) continue
    const atrP = yd.atrPips[i] ?? 0
    if (!(atrP <= 0 || atrP >= gate.minAtrPips)) continue
    const profile = fx ? SESSION_PROFILES[fx] : SESSION_PROFILES.london
    const utA = yd.ut[`${profile.utKey}/${profile.utAtr}`]!
    const sslA = yd.ssl[profile.sslLen]!
    const ut = utA[i]!
    const utPrev = utA[i - 1]!
    const ssl = sslA[i]!
    if (Number.isNaN(ut) || Number.isNaN(utPrev) || Number.isNaN(ssl)) continue
    const utFlipLong = ut > 0 && utPrev <= 0
    const utFlipShort = ut < 0 && utPrev >= 0
    const sslLong = ssl > 0
    const sslShort = ssl < 0
    const h = yd.htf[i]!
    const htfLong = !Number.isNaN(h) && h > 0
    const htfShort = !Number.isNaN(h) && h < 0
    const e21 = yd.ema21[i]!
    const e55 = yd.ema55[i]!
    const emaLong = !profile.requireEma || (!Number.isNaN(e21) && !Number.isNaN(e55) && e21 > e55)
    const emaShort = !profile.requireEma || (!Number.isNaN(e21) && !Number.isNaN(e55) && e21 < e55)
    let confirmLong = sslLong && emaLong
    let confirmShort = sslShort && emaShort
    const vw = yd.vwap[i]!
    if (profile.requireVwap && !Number.isNaN(vw)) {
      confirmLong = confirmLong && c.close >= vw
      confirmShort = confirmShort && c.close <= vw
    }
    let buy = utFlipLong && confirmLong
    let sell = utFlipShort && confirmShort
    const adxV = yd.adx[i]!
    if (Number.isNaN(adxV) || adxV < gate.adxMin) { buy = false; sell = false }
    const diLong = !Number.isNaN(yd.adxPdi[i]!) && yd.adxPdi[i]! > yd.adxMdi[i]!
    const diShort = !Number.isNaN(yd.adxMdi[i]!) && yd.adxMdi[i]! > yd.adxPdi[i]!
    if (gate.htf) {
      if (buy && !htfLong) buy = false
      if (sell && !htfShort) sell = false
    }
    if (gate.di) {
      if (buy && !diLong) buy = false
      if (sell && !diShort) sell = false
    }
    if (gate.wt) {
      const w1 = yd.wt1[i]!; const w2 = yd.wt2[i]!
      if (Number.isNaN(w1) || Number.isNaN(w2)) { buy = false; sell = false }
      else {
        if (buy && !(w1 > w2)) buy = false
        if (sell && !(w1 < w2)) sell = false
      }
    }
    if (gate.rsi) {
      const rv = yd.rsi[i]!
      if (Number.isNaN(rv)) { buy = false; sell = false }
      else {
        if (buy && !(rv >= 40 && rv <= 65)) buy = false
        if (sell && !(rv >= 35 && rv <= 60)) sell = false
      }
    }
    if (!buy && !sell) continue
    out.push({ idx: i, time: c.time, side: buy ? 'BUY' : 'SELL', grade: !Number.isNaN(adxV) && adxV >= 28 ? 'S' : 'A', session: fx })
    lastIdx = i
  }
  return out
}

function simulate(yd: YearData, sigs: Signal[], exit: ExitCfg, pip: number, extra: number) {
  const { candles } = yd
  const byTime = new Map<number, number>()
  for (let i = 0; i < candles.length; i++) byTime.set(candles[i]!.time, i)
  const sorted = [...sigs].sort((a, b) => a.time - b.time)
  let net = 0; let n = 0; let wins = 0
  const days = new Set<string>()
  let busyUntil = -1
  const { sl, tp, hold, beTrig, beLock } = exit
  for (const sig of sorted) {
    const si = byTime.get(sig.time)
    if (si == null || si <= busyUntil || si + 1 >= candles.length) continue
    const long = sig.side === 'BUY'
    const next = candles[si + 1]!
    const entry = long ? next.open + SIM_SPREAD * pip * 0.5 : next.open - SIM_SPREAD * pip * 0.5
    let stop = long ? entry - sl * pip : entry + sl * pip
    const target = long ? entry + tp * pip : entry - tp * pip
    let beArmed = false
    let exitPx = next.close
    let closed = false
    let busy = candles.length - 1
    for (let j = si + 1; j < candles.length; j++) {
      const c = candles[j]!
      const prev = candles[j - 1]!
      const held = j - (si + 1)
      if (beTrig < 900 && !beArmed) {
        const favor = long ? (c.high - entry) / pip : (entry - c.low) / pip
        if (favor >= beTrig) {
          beArmed = true
          const lock = entry + (long ? 1 : -1) * beLock * pip
          stop = long ? Math.max(stop, lock) : Math.min(stop, lock)
        }
      }
      const hitSl = long ? c.low <= stop : c.high >= stop
      const hitTp = long ? c.high >= target : c.low <= target
      if (c.time - prev.time > 120) { exitPx = prev.close; closed = true; busy = j - 1; break }
      if (hitSl) { exitPx = stop; closed = true; busy = j; break }
      if (hitTp) { exitPx = target; closed = true; busy = j; break }
      if (held >= hold) { exitPx = c.close; closed = true; busy = j; break }
    }
    if (!closed) exitPx = candles[candles.length - 1]!.close
    busyUntil = busy
    const rawPre = long ? (exitPx - entry) / pip : (entry - exitPx) / pip
    if (rawPre < -sl) exitPx = stop
    const raw = long ? (exitPx - entry) / pip : (entry - exitPx) / pip
    const pnl = Math.round((raw - SIM_SPREAD) * 10) / 10 - extra
    net += pnl; n += 1
    if (pnl > 0) wins += 1
    days.add(new Date(next.time * 1000).toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' }))
  }
  return { n, wins, wr: n ? Math.round((wins / n) * 1000) / 10 : 0, net: Math.round(net * 10) / 10, days: Math.max(1, days.size), ev: n ? net / n : 0 }
}

interface ComboResult {
  pair: PairId; gate: GateCfg; allow: string[]; exit: ExitCfg
  perYear: Record<string, { n: number; net: number; days: number; wr: number; ev: number }>
  totalNet: number; totalDaily: number; trainDaily: number; holdDaily: number
  posYears: number; minYearDaily: number; tpd: number; nTotal: number; score: number; eligible: boolean
}

function scoreCombo(pair: PairId, gate: GateCfg, allow: string[], exit: ExitCfg, perYear: Record<string, { n: number; net: number; days: number; wr: number; ev: number }>): ComboResult {
  let totalNet = 0; let totalDays = 0; let trainNet = 0; let trainDays = 0
  let holdNet = 0; let holdDays = 0; let nTotal = 0; let posYears = 0
  let minYearDaily = Infinity
  for (const y of YEARS) {
    const r = perYear[String(y)]
    if (!r) continue
    totalNet += r.net; totalDays += r.days; nTotal += r.n
    if (r.net > 0) posYears += 1
    const dy = r.days > 0 ? r.net / r.days : 0
    minYearDaily = Math.min(minYearDaily, dy)
    if (y <= 2024) { trainNet += r.net; trainDays += r.days } else { holdNet += r.net; holdDays += r.days }
  }
  const trainDaily = trainDays > 0 ? trainNet / trainDays : 0
  const holdDaily = holdDays > 0 ? holdNet / holdDays : 0
  const totalDaily = totalDays > 0 ? totalNet / totalDays : 0
  const tpd = totalDays > 0 ? nTotal / totalDays : 0
  const minN = pair === 'EURUSD' ? 60 : 120
  const eligible = nTotal >= minN && tpd >= 0.3 && tpd <= 3.5 && holdDaily > 0 && posYears >= 3
  const score = 0.45 * trainDaily + 0.25 * holdDaily + 0.3 * (minYearDaily === Infinity ? 0 : minYearDaily)
  return {
    pair, gate, allow, exit, perYear,
    totalNet: Math.round(totalNet * 10) / 10,
    totalDaily: Math.round(totalDaily * 100) / 100,
    trainDaily: Math.round(trainDaily * 100) / 100,
    holdDaily: Math.round(holdDaily * 100) / 100,
    posYears,
    minYearDaily: Math.round(minYearDaily * 100) / 100,
    tpd: Math.round(tpd * 100) / 100,
    nTotal,
    score: Math.round(score * 100) / 100,
    eligible,
  }
}

const ALLOW_MAP: Record<string, Set<FxSession | 'off'> | null> = {
  all: null,
  sess: new Set(['tokyo', 'london', 'ny']),
  tokyo: new Set(['tokyo']),
  'tokyo+london': new Set(['tokyo', 'london']),
}

// Stage-A anchors from search_desk5_robust.ts + drop variants
const ANCHORS: Record<PairId, { gate: GateCfg; allow: string[] }[]> = {
  USDJPY: [
    { gate: { adxMin: 28, minAtrPips: 2.4, cool: 20, htf: true, wt: true, di: true, rsi: true }, allow: ['tokyo+london'] },
    { gate: { adxMin: 28, minAtrPips: 1.6, cool: 20, htf: true, wt: true, di: true, rsi: true }, allow: ['tokyo+london'] },
  ],
  EURJPY: [
    { gate: { adxMin: 28, minAtrPips: 2.4, cool: 40, htf: false, wt: true, di: true, rsi: true }, allow: ['tokyo+london'] },
    { gate: { adxMin: 24, minAtrPips: 2.4, cool: 40, htf: false, wt: true, di: true, rsi: true }, allow: ['sess'] },
  ],
  EURUSD: [
    { gate: { adxMin: 28, minAtrPips: 1.4, cool: 20, htf: true, wt: true, di: true, rsi: true }, allow: ['sess'] },
    { gate: { adxMin: 28, minAtrPips: 1.4, cool: 20, htf: true, wt: true, di: true, rsi: true }, allow: ['tokyo+london'] },
  ],
  AUDJPY: [
    { gate: { adxMin: 28, minAtrPips: 2.4, cool: 40, htf: false, wt: true, di: true, rsi: true }, allow: ['tokyo+london'] },
    { gate: { adxMin: 28, minAtrPips: 2.4, cool: 40, htf: true, wt: true, di: true, rsi: true }, allow: ['tokyo+london'] },
  ],
  GBPJPY: [
    { gate: { adxMin: 28, minAtrPips: 2.4, cool: 40, htf: true, wt: true, di: true, rsi: true }, allow: ['sess'] },
    { gate: { adxMin: 28, minAtrPips: 2.4, cool: 40, htf: true, wt: true, di: true, rsi: true }, allow: ['tokyo+london'] },
  ],
}

function gateVariants(pair: PairId, base: GateCfg): GateCfg[] {
  const out: GateCfg[] = [base]
  out.push({ ...base, wt: false })
  out.push({ ...base, rsi: false })
  out.push({ ...base, wt: false, rsi: false })
  out.push({ ...base, adxMin: pair === 'EURUSD' ? 32 : 32 })
  const altAtr = pair === 'EURUSD' ? 1.1 : 2.0
  out.push({ ...base, minAtrPips: altAtr })
  out.push({ ...base, cool: 60 })
  out.push({ ...base, htf: !base.htf })
  return out
}

const report: Record<string, unknown> = { at: new Date().toISOString(), pairs: {} }

for (const pairId of PAIRS) {
  const pair = getPair(pairId)
  const extra = Math.max(0, deskBoardSpreadPips(pairId) - SIM_SPREAD)
  console.log(`\n=== ${pairId} refine ===`)
  const yearsData: Record<string, YearData> = {}
  for (const y of YEARS) {
    const candles = loadYear(pairId, y)
    if (candles.length < 400) continue
    yearsData[String(y)] = buildYear(candles, pair.pip)
    console.log(`  built ${y} bars=${candles.length}`)
  }

  // exits: sl×tp cross with beTrig in {6, sl}, hold 60; then be/hold refine implied by cross below
  const exits: ExitCfg[] = []
  for (const sl of [8, 10, 12, 14, 16, 20]) {
    for (const tp of [8, 10, 12, 16, 20, 24, 30, 36]) {
      if (tp < sl * 0.5) continue
      for (const beTrig of [6, sl]) {
        exits.push({ sl, tp, hold: 60, beTrig, beLock: 2 })
      }
    }
  }
  // shorter/longer holds for a mid exit
  for (const hold of [30, 45, 90, 120]) {
    exits.push({ sl: 12, tp: 12, hold, beTrig: 6, beLock: 2 })
    exits.push({ sl: 16, tp: 30, hold, beTrig: 16, beLock: 2 })
  }

  const results: ComboResult[] = []
  const sigCache = new Map<string, Signal[]>()
  const combos = ANCHORS[pairId].flatMap((a) => {
    const vs = gateVariants(pairId, a.gate)
    const allows = [a.allow[0]!, 'sess', 'tokyo+london', 'all'] as const
    const seen = new Set<string>()
    const list: { gate: GateCfg; allowKey: string }[] = []
    for (const g of vs) {
      for (const allowKey of allows) {
        const k = `${g.adxMin},${g.minAtrPips},${g.cool},${g.htf},${g.wt},${g.di},${g.rsi}|${allowKey}`
        if (seen.has(k)) continue
        seen.add(k)
        list.push({ gate: g, allowKey })
      }
    }
    return list
  })

  for (let ci = 0; ci < combos.length; ci++) {
    const { gate, allowKey } = combos[ci]!
    const allow = ALLOW_MAP[allowKey]!
    const perYearSigs: Record<string, Signal[]> = {}
    for (const y of YEARS) {
      const yd = yearsData[String(y)]
      if (!yd) continue
      const key = `${ci}|${y}`
      let s = sigCache.get(key)
      if (!s) { s = genSignals(yd, gate, allow); sigCache.set(key, s) }
      perYearSigs[String(y)] = s
    }
    for (const exit of exits) {
      const perYear: Record<string, { n: number; net: number; days: number; wr: number; ev: number }> = {}
      for (const y of YEARS) {
        const yd = yearsData[String(y)]
        if (!yd) continue
        perYear[String(y)] = simulate(yd, perYearSigs[String(y)]!, exit, pair.pip, extra)
      }
      results.push(scoreCombo(pairId, gate, [allowKey], exit, perYear))
    }
    if (ci % 10 === 0) console.log(`  combos ${ci + 1}/${combos.length} results=${results.length}`)
  }

  results.sort((a, b) => b.score - a.score)
  const top = results.slice(0, 25)
  console.log(`  TOP: ${top[0] ? `score=${top[0].score} daily=${top[0].totalDaily} hold=${top[0].holdDaily} gate=${JSON.stringify(top[0].gate)} allow=${top[0].allow} exit=${JSON.stringify(top[0].exit)}` : 'none'}`)
  ;(report.pairs as Record<string, unknown>)[pairId] = {
    label: pair.label,
    extraSpread: extra,
    tried: results.length,
    eligibleCount: results.filter((r) => r.eligible).length,
    top,
  }
}

mkdirSync('backtest/out', { recursive: true })
writeFileSync('backtest/out/desk5_refine_search.json', JSON.stringify(report, null, 2))
console.log('\nwrote backtest/out/desk5_refine_search.json')
