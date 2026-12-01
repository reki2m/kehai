/**
 * Desk-5 hist scorecard: Peak SL12/TP24 on available Dukascopy M1,
 * then reprice with GMO principal spreads (sim base uses 0.2p).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import type { Candle } from '../src/lib/marketData.ts'
import { getPair, type PairId } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { simulateHistTrades, type HistTrade } from '../src/lib/histTrades.ts'
import { SIMPLE } from '../src/lib/simpleSignal.ts'
import { deskBoardSpreadPips } from '../src/lib/filters.ts'

const PAIR_IDS: PairId[] = [
  'USDJPY',
  'EURJPY',
  'EURUSD',
  'AUDJPY',
  'GBPJPY',
]

const SIM_SPREAD = 0.2

const S = SIMPLE as {
  slPips: number
  tpPips: number
  useFixedRisk: boolean
  slMin: number
  slMax: number
  tpMin: number
  tpMax: number
  maxHoldBars: number
  beTriggerPips: number
  beLockPips: number
  maxLossPips: number
  dailyLossCapPips: number
}

S.useFixedRisk = true
S.slPips = 12
S.tpPips = 24
S.slMin = 12
S.slMax = 12
S.tpMin = 24
S.tpMax = 24
S.maxHoldBars = 90
S.beTriggerPips = 12
S.beLockPips = 2
S.maxLossPips = 12
S.dailyLossCapPips = 12

function loadCandles(paths: string[]): Candle[] {
  const by = new Map<number, Candle>()
  for (const p of paths) {
    if (!existsSync(p)) continue
    const j = JSON.parse(readFileSync(p, 'utf8'))
    const arr = Array.isArray(j) ? j : j.candles
    for (const c of arr) {
      by.set(c.time, {
        time: c.time,
        open: +c.open,
        high: +c.high,
        low: +c.low,
        close: +c.close,
        volume: +(c.volume ?? 0),
      })
    }
  }
  return [...by.values()].sort((a, b) => a.time - b.time)
}

function pathsFor(pairId: PairId): { paths: string[]; label: string } {
  if (pairId === 'USDJPY') {
    const long = [
      'backtest/data/usdjpy_m1_dukascopy_2026aug.json',
      'backtest/data/usdjpy_m1_dukascopy_2026sep.json',
      'backtest/data/usdjpy_m1_dukascopy_2026oct.json',
    ]
    return { paths: long, label: 'duka_aug_sep_oct' }
  }
  const desk = ['2026aug', '2026sep', '2026oct'].map(
    (m) => `backtest/data/duka_desk4/${pairId}_m1_${m}.json`,
  )
  const have = desk.filter((p) => existsSync(p))
  const oct = `backtest/data/duka_multi/${pairId}_m1_2026oct.json`
  const paths = [...have]
  if (existsSync(oct) && !have.includes(oct)) paths.push(oct)
  const label =
    have.length >= 3
      ? 'duka_aug_sep_oct'
      : have.length >= 1
        ? `duka_partial_${have.length}+oct`
        : existsSync(oct)
          ? 'duka_oct'
          : 'missing'
  return { paths, label }
}

function jstDay(t: number): string {
  return new Date(t * 1000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Tokyo',
  })
}

function jstStamp(t: number): string {
  return new Date(t * 1000).toLocaleString('sv-SE', {
    timeZone: 'Asia/Tokyo',
  })
}

function dailyMap(trades: HistTrade[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of trades) {
    const d = jstDay(t.exitTime)
    m.set(d, (m.get(d) ?? 0) + t.pnlPips)
  }
  return m
}

function round(n: number, d = 2): number {
  const p = 10 ** d
  return Math.round(n * p) / p
}

type PairRow = {
  pairId: PairId
  label: string
  source: string
  from: string
  to: string
  bars: number
  days: number
  n: number
  tpd: number
  wr: number
  evSim02: number
  dailySim02: number
  netSim02: number
  gmoSpread: number
  extraSpread: number
  evGmo: number
  dailyGmo: number
  netGmo: number
  daily: Map<string, number>
}

const pairs: PairRow[] = []

for (const pairId of PAIR_IDS) {
  const { paths, label } = pathsFor(pairId)
  const candles = loadCandles(paths)
  const pair = getPair(pairId)
  const gmo = deskBoardSpreadPips(pairId)
  const extra = Math.max(0, gmo - SIM_SPREAD)
  if (candles.length < 400) {
    console.log(pairId, 'SKIP bars', candles.length, label)
    continue
  }
  const from = candles[Math.min(200, candles.length - 1)]!.time
  const sigs = listHistoricalSignals(candles, pair, from)
  const sum = simulateHistTrades(candles, sigs, pair)
  const netGmo = sum.netPips - extra * sum.n
  const evGmo = sum.n > 0 ? netGmo / sum.n : 0
  const dailyGmo = sum.days > 0 ? netGmo / sum.days : 0
  const row: PairRow = {
    pairId,
    label: pair.label,
    source: label,
    from: jstStamp(candles[0]!.time),
    to: jstStamp(candles[candles.length - 1]!.time),
    bars: candles.length,
    days: sum.days,
    n: sum.n,
    tpd: sum.tradesPerDay,
    wr: sum.winRate,
    evSim02: round(sum.evPips),
    dailySim02: sum.days > 0 ? round(sum.netPips / sum.days) : 0,
    netSim02: round(sum.netPips, 1),
    gmoSpread: gmo,
    extraSpread: round(extra),
    evGmo: round(evGmo),
    dailyGmo: round(dailyGmo),
    netGmo: round(netGmo, 1),
    daily: dailyMap(sum.trades),
  }
  // Adjust daily map for GMO extra: subtract extra/n * n_day ≈ distribute by trade count per day
  // Simpler: scale each day's pnl by netGmo/netSim if netSim != 0
  if (sum.netPips !== 0) {
    const scale = netGmo / sum.netPips
    for (const [d, v] of [...row.daily.entries()]) {
      row.daily.set(d, v * scale)
    }
  } else if (extra > 0 && sum.n > 0) {
    // all zero-ish — leave
  }
  pairs.push(row)
  console.log(
    pairId,
    label,
    `n=${sum.n}`,
    `wr=${sum.winRate}%`,
    `dailySim=${row.dailySim02}`,
    `dailyGmo=${row.dailyGmo}`,
    `netGmo=${row.netGmo}`,
  )
}

function bookFor(ids: PairId[], name: string) {
  const rows = pairs.filter((p) => ids.includes(p.pairId))
  if (!rows.length) return null
  const daySet = new Set<string>()
  for (const r of rows) for (const d of r.daily.keys()) daySet.add(d)
  const days = [...daySet].sort()
  const series = days.map((d) =>
    rows.reduce((s, r) => s + (r.daily.get(d) ?? 0), 0),
  )
  const net = series.reduce((s, v) => s + v, 0)
  const mean = days.length ? net / days.length : 0
  let wins = 0
  for (const v of series) if (v > 0) wins++
  return {
    name,
    pairs: rows.map((r) => r.pairId),
    days: days.length,
    trades: rows.reduce((s, r) => s + r.n, 0),
    netGmo: round(net, 1),
    dailyGmo: round(mean),
    winDaysPct: days.length ? round((100 * wins) / days.length, 1) : 0,
    naiveSumDaily: round(rows.reduce((s, r) => s + r.dailyGmo, 0)),
  }
}

// Overlap window: Oct only for all five when available
const octStart = '2026-10-01'
const octEnd = '2026-10-31'
function clipOct(row: PairRow): Map<string, number> {
  const m = new Map<string, number>()
  for (const [d, v] of row.daily) {
    if (d >= octStart && d <= octEnd) m.set(d, v)
  }
  return m
}

function bookOct5() {
  const rows = pairs.map((r) => ({ ...r, daily: clipOct(r) }))
  const withTrades = rows.filter((r) => [...r.daily.values()].some((v) => v !== 0) || r.n > 0)
  const daySet = new Set<string>()
  for (const r of rows) for (const d of r.daily.keys()) daySet.add(d)
  // Also include days from any pair in oct range even if 0
  for (const r of pairs) {
    for (const d of r.daily.keys()) {
      if (d >= octStart && d <= octEnd) daySet.add(d)
    }
  }
  const days = [...daySet].sort()
  if (!days.length) return null
  const series = days.map((d) =>
    rows.reduce((s, r) => s + (r.daily.get(d) ?? 0), 0),
  )
  const net = series.reduce((s, v) => s + v, 0)
  const mean = net / days.length
  let wins = 0
  for (const v of series) if (v > 0) wins++
  const perPair = rows.map((r) => {
    const netP = [...r.daily.values()].reduce((s, v) => s + v, 0)
    const nApprox = r.source.includes('oct') || r.days > 0 ? r.n : 0
    return {
      pairId: r.pairId,
      label: r.label,
      netGmoOct: round(netP, 1),
      // rough: scale n by oct share of days
      daysInOct: [...r.daily.keys()].length,
      tradesAllWindow: nApprox,
      dailyGmoAll: r.dailyGmo,
    }
  })
  return {
    name: 'oct_2026_all5_overlap',
    pairs: PAIR_IDS,
    days: days.length,
    netGmo: round(net, 1),
    dailyGmo: round(mean),
    winDaysPct: round((100 * wins) / days.length, 1),
    perPair,
    note: '日次合算（銘柄ごと1ポジ前提・同時エントリー制限なし）· GMOスプレッド調整済',
    covered: withTrades.map((r) => r.pairId),
  }
}

const books = [
  bookFor(['USDJPY'], 'usdjpy_only_aug_oct'),
  bookFor(['USDJPY', 'EURJPY', 'EURUSD'], 'core3_available'),
  bookFor(PAIR_IDS, 'all5_naive_available_windows'),
  bookOct5(),
].filter(Boolean)

const out = {
  at: new Date().toISOString(),
  setup: {
    entry: 'Peak Drive (evaluateSimple hist)',
    exit: 'SL12 / TP24 / hold90 / BE@SL',
    simSpreadPips: SIM_SPREAD,
    gmoNote:
      'evGmo/dailyGmo = sim(0.2p) から銘柄別GMO通常帯との差分を1トレードあたり控除',
  },
  pairs: pairs.map(({ daily: _d, ...rest }) => rest),
  books,
  verdict: {
    headline:
      pairs.find((p) => p.pairId === 'USDJPY')?.dailyGmo != null
        ? `ドル円だけで日次おおよそ ${pairs.find((p) => p.pairId === 'USDJPY')!.dailyGmo}p（GMO0.2込）`
        : 'データ不足',
    caution:
      '他銘柄は期間が短い／スプレッドが厚い。5種合算は相関で日次が薄まる。常勝ではない。',
  },
}

mkdirSync('backtest/out', { recursive: true })
writeFileSync(
  'backtest/out/desk5_hist_scorecard.json',
  JSON.stringify(out, null, 2),
)
console.log('\n=== BOOKS ===')
console.log(JSON.stringify(books, null, 2))
console.log('wrote backtest/out/desk5_hist_scorecard.json')
