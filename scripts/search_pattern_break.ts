/**
 * Breakthrough hunt: pattern structures ± UT Peak gates vs locked Peak Drive.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { getPair } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { simulateHistTrades } from '../src/lib/histTrades.ts'
import { SIMPLE } from '../src/lib/simpleSignal.ts'
import { detectPatternHits } from '../src/lib/patternStructures.ts'
import {
  SESSION_PROFILES,
  detectFxSession,
  isFxWeekday,
  isNoonSignalWindow,
} from '../src/lib/apex.ts'
import { newsBlackout } from '../src/lib/filters.ts'
import { adx, utBotTrail } from '../src/lib/indicators.ts'
import type { Candle } from '../src/lib/marketData.ts'
import type { HistSignal } from '../src/lib/signalHistory.ts'

function load(files: string[]) {
  const by = new Map<number, any>()
  for (const f of files) {
    if (!existsSync(f)) continue
    for (const c of JSON.parse(readFileSync(f, 'utf8'))) by.set(c.time, c)
  }
  return [...by.values()]
    .map((c) => ({
      time: c.time,
      open: +c.open,
      high: +c.high,
      low: +c.low,
      close: +c.close,
      volume: 0,
    }))
    .sort((a, b) => a.time - b.time) as Candle[]
}

const candles = load([
  'backtest/data/usdjpy_m1_dukascopy_2026aug.json',
  'backtest/data/usdjpy_m1_dukascopy_2026sep.json',
  'backtest/data/usdjpy_m1_dukascopy_2026oct.json',
])
const pair = getPair('USDJPY')
const from = Date.UTC(2026, 7, 1) / 1000
const S = SIMPLE as any
S.slPips = 12
S.tpPips = 24
S.useFixedRisk = true
S.slMin = 12
S.slMax = 12
S.tpMin = 24
S.tpMax = 24
S.maxHoldBars = 90

function summarize(label: string, sigs: HistSignal[]) {
  const sum = simulateHistTrades(candles, sigs, pair)
  const daily = sum.days > 0 ? sum.netPips / sum.days : 0
  return {
    label,
    n: sum.n,
    tpd: sum.tradesPerDay,
    wr: sum.winRate,
    ev: sum.evPips,
    daily: Math.round(daily * 100) / 100,
    net: Math.round(sum.netPips * 10) / 10,
    worst: sum.trades.length
      ? Math.min(...sum.trades.map((t) => t.pnlPips))
      : 0,
  }
}

const peak = summarize(
  'PEAK',
  listHistoricalSignals(candles, pair, from),
)
console.log('PEAK', peak)

const hits = detectPatternHits(candles, { swing: 3, tolPct: 0.0015 })
const kinds = [
  'double_top',
  'double_bottom',
  'hs',
  'ihs',
  'hs_negate',
  'ihs_negate',
] as const

function hitsToSigs(
  filter: (h: (typeof hits)[0]) => boolean,
  cool = 5,
): HistSignal[] {
  const out: HistSignal[] = []
  let last = -9999
  const byTime = new Map(candles.map((c, i) => [c.time, i]))
  for (const h of hits) {
    if (!filter(h)) continue
    if (h.time < from) continue
    const i = byTime.get(h.time)
    if (i == null) continue
    if (i - last < cool) continue
    if (!isFxWeekday(h.time)) continue
    if (newsBlackout(h.time)) continue
    out.push({
      time: h.time,
      side: h.side,
      price: candles[i]!.close,
      prime: true,
      grade: 'A',
      track: 'honmei',
      sizeHint: 1,
    })
    last = i
  }
  return out
}

const rows = [peak]
for (const k of kinds) {
  rows.push(summarize(`PAT_${k}`, hitsToSigs((h) => h.kind === k)))
}
rows.push(
  summarize(
    'PAT_all_classic',
    hitsToSigs((h) =>
      ['double_top', 'double_bottom', 'hs', 'ihs'].includes(h.kind),
    ),
  ),
)
rows.push(
  summarize(
    'PAT_negate_only',
    hitsToSigs((h) => h.kind === 'hs_negate' || h.kind === 'ihs_negate'),
  ),
)
rows.push(
  summarize(
    'PAT_all',
    hitsToSigs(() => true),
  ),
)

// UT flip AND same-side pattern within last N bars
function utAndPattern(windowBars: number, kindsOk: string[]) {
  const profiles = [
    SESSION_PROFILES.tokyo,
    SESSION_PROFILES.london,
    SESSION_PROFILES.ny,
  ]
  const utBy = new Map<string, Map<number, number>>()
  for (const p of profiles) {
    const key = `${p.utKey}/${p.utAtr}`
    if (utBy.has(key)) continue
    const { direction } = utBotTrail(candles, p.utKey, p.utAtr)
    utBy.set(key, new Map(direction.map((d) => [d.time, d.value])))
  }
  const adxMap = new Map(adx(candles, 14).map((d) => [d.time, d]))
  const hitBy = new Map<number, typeof hits>()
  for (const h of hits) {
    if (!kindsOk.includes(h.kind)) continue
    const list = hitBy.get(h.time) ?? []
    list.push(h)
    hitBy.set(h.time, list)
  }
  const out: HistSignal[] = []
  let lastIdx = -9999
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i]!
    if (c.time < from) continue
    if (i - lastIdx < 5) continue
    if (!isFxWeekday(c.time) || newsBlackout(c.time)) continue
    const fx = detectFxSession(c.time)
    if (!fx) continue
    const p = SESSION_PROFILES[fx]
    const um = utBy.get(`${p.utKey}/${p.utAtr}`)
    if (!um) continue
    const u = um.get(c.time)
    const up = um.get(candles[i - 1]!.time)
    if (u == null || up == null) continue
    const flipLong = u > 0 && up <= 0
    const flipShort = u < 0 && up >= 0
    if (!flipLong && !flipShort) continue
    const noon = isNoonSignalWindow(c.time)
    const a = adxMap.get(c.time)
    if (!a || a.adx < (noon ? 24 : 28)) continue
    let ok = false
    for (let j = Math.max(0, i - windowBars); j <= i; j++) {
      const hs = hitBy.get(candles[j]!.time)
      if (!hs) continue
      if (flipLong && hs.some((h) => h.side === 'BUY')) ok = true
      if (flipShort && hs.some((h) => h.side === 'SELL')) ok = true
    }
    if (!ok) continue
    out.push({
      time: c.time,
      side: flipLong ? 'BUY' : 'SELL',
      price: c.close,
      prime: true,
      grade: 'A',
      track: 'honmei',
      sizeHint: 1,
    })
    lastIdx = i
  }
  return out
}

rows.push(
  summarize(
    'UT+PAT_classic_30',
    utAndPattern(30, ['double_top', 'double_bottom', 'hs', 'ihs']),
  ),
)
rows.push(
  summarize(
    'UT+PAT_negate_30',
    utAndPattern(30, ['hs_negate', 'ihs_negate']),
  ),
)
rows.push(
  summarize(
    'UT+PAT_all_30',
    utAndPattern(30, [...kinds]),
  ),
)

rows.sort((a, b) => b.daily - a.daily)
mkdirSync('backtest/out', { recursive: true })
writeFileSync(
  'backtest/out/pattern_break_search.json',
  JSON.stringify({ peak, rows }, null, 2),
)
console.log('\nRANK')
for (const r of rows) {
  console.log(
    r.label.padEnd(22),
    'daily',
    String(r.daily).padStart(6),
    'ev',
    String(r.ev).padStart(6),
    'n',
    r.n,
    'wr',
    r.wr,
  )
}
const beat = rows.filter(
  (r) => r.label !== 'PEAK' && r.n >= 20 && r.daily > peak.daily + 0.05,
)
console.log('\nBEAT_PEAK', beat.length)
