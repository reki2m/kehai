/**
 * Peak Drive entries fixed — hunt exit upgrades (BE / trail / hold).
 * Prefer Aug–Oct daily ≥ Peak and better YTD + Nov.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { getPair } from '../src/lib/pairs.ts'
import { listHistoricalSignals } from '../src/lib/signalHistory.ts'
import { atr } from '../src/lib/indicators.ts'
import type { Candle } from '../src/lib/marketData.ts'
import type { HistSignal } from '../src/lib/signalHistory.ts'

const PIP = 0.01
const SPREAD = 0.2

function load(files: string[]) {
  const by = new Map<number, any>()
  for (const f of files) {
    if (!existsSync(f)) continue
    const j = JSON.parse(readFileSync(f, 'utf8'))
    const arr = Array.isArray(j) ? j : j.candles
    for (const c of arr) by.set(c.time, c)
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

function jstDay(t: number) {
  return new Date(t * 1000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Tokyo',
  })
}

type ExitCfg = {
  label: string
  sl: number
  tp: number
  hold: number
  bePips: number
  beLockPips: number
  trailPips: number
  trailAlways: boolean
}

function simulate(candles: Candle[], signals: HistSignal[], cfg: ExitCfg) {
  const byTime = new Map(candles.map((c, i) => [c.time, i]))
  const sorted = [...signals].sort((a, b) => a.time - b.time)
  const pnls: number[] = []
  const entryDays = new Set<string>()
  let busyUntil = -1
  const reasons: Record<string, number> = {}

  for (const sig of sorted) {
    const si = byTime.get(sig.time)
    if (si == null || si <= busyUntil || si + 1 >= candles.length) continue
    const next = candles[si + 1]!
    const long = sig.side === 'BUY'
    const entry = long
      ? next.open + SPREAD * PIP * 0.5
      : next.open - SPREAD * PIP * 0.5
    let stop = long ? entry - cfg.sl * PIP : entry + cfg.sl * PIP
    const target = long ? entry + cfg.tp * PIP : entry - cfg.tp * PIP
    let beArmed = false
    let exit = next.close
    let reason = 'TIME'
    let closed = false
    let exitIdx = si + 1

    for (let j = si + 1; j < candles.length; j++) {
      const c = candles[j]!
      const prev = candles[j - 1]!
      const held = j - (si + 1)
      if (c.time - prev.time > 120) {
        exit = prev.close
        reason = 'GAP'
        closed = true
        exitIdx = j - 1
        break
      }

      const favorHi = long ? (c.high - entry) / PIP : (entry - c.low) / PIP
      if (cfg.bePips > 0 && !beArmed && favorHi >= cfg.bePips) {
        beArmed = true
        const lock = entry + (long ? 1 : -1) * cfg.beLockPips * PIP
        stop = long ? Math.max(stop, lock) : Math.min(stop, lock)
      }
      if (cfg.trailPips > 0 && (beArmed || cfg.trailAlways)) {
        if (long) {
          const cand = c.close - cfg.trailPips * PIP
          if (cand > stop) stop = cand
        } else {
          const cand = c.close + cfg.trailPips * PIP
          if (cand < stop) stop = cand
        }
      }

      const hitSl = long ? c.low <= stop : c.high >= stop
      const hitTp = long ? c.high >= target : c.low <= target
      if (hitSl) {
        exit = stop
        reason = beArmed ? 'BE_SL' : 'SL'
        closed = true
        exitIdx = j
        break
      }
      if (hitTp) {
        exit = target
        reason = 'TP'
        closed = true
        exitIdx = j
        break
      }
      if (held >= cfg.hold) {
        exit = c.close
        reason = 'TIME'
        closed = true
        exitIdx = j
        break
      }
    }
    if (!closed) {
      exit = candles[candles.length - 1]!.close
      exitIdx = candles.length - 1
    }
    busyUntil = exitIdx
    let raw = long ? (exit - entry) / PIP : (entry - exit) / PIP
    if (raw < -cfg.sl) raw = -cfg.sl
    const pnl = Math.round((raw - SPREAD) * 10) / 10
    pnls.push(pnl)
    entryDays.add(jstDay(next.time))
    reasons[reason] = (reasons[reason] || 0) + 1
  }

  const n = pnls.length
  const wins = pnls.filter((p) => p > 0).length
  const net = Math.round(pnls.reduce((s, p) => s + p, 0) * 10) / 10
  const d = Math.max(1, entryDays.size)
  return {
    n,
    wr: n ? Math.round((wins / n) * 1000) / 10 : 0,
    ev: n ? Math.round((net / n) * 100) / 100 : 0,
    net,
    daily: Math.round((net / d) * 100) / 100,
    days: d,
    reasons,
  }
}

const pair = getPair('USDJPY')
const months = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
]
const ao = load(
  ['aug', 'sep', 'oct'].map(
    (m) => `backtest/data/usdjpy_m1_dukascopy_2026${m}.json`,
  ),
)
const ytd = load(
  months.map((m) => `backtest/data/usdjpy_m1_dukascopy_2026${m}.json`),
)
const nov = existsSync('public/live/hist_USDJPY_1m.json')
  ? load(['public/live/hist_USDJPY_1m.json'])
  : []

const sigAO = listHistoricalSignals(ao, pair, Date.UTC(2026, 7, 1) / 1000)
const sigYtd = listHistoricalSignals(ytd, pair, ytd[200]!.time)
const sigNov = nov.length
  ? listHistoricalSignals(nov, pair, nov[120]!.time)
  : []

const base: ExitCfg = {
  label: 'PEAK_12_24_h90',
  sl: 12,
  tp: 24,
  hold: 90,
  bePips: 0,
  beLockPips: 0,
  trailPips: 0,
  trailAlways: false,
}

const cfgs: ExitCfg[] = [base]
for (const hold of [50, 60, 75, 90]) {
  for (const be of [0, 8, 10, 12]) {
    for (const lock of [0, 1, 2]) {
      if (be === 0 && lock !== 0) continue
      for (const trail of [0, 6, 8, 10]) {
        if (be === 0 && trail > 0) {
          cfgs.push({
            label: `h${hold}_tr${trail}_always`,
            sl: 12,
            tp: 24,
            hold,
            bePips: 0,
            beLockPips: 0,
            trailPips: trail,
            trailAlways: true,
          })
        }
        cfgs.push({
          label: `h${hold}_be${be}_lk${lock}_tr${trail}`,
          sl: 12,
          tp: 24,
          hold,
          bePips: be,
          beLockPips: be === 0 ? 0 : lock,
          trailPips: trail,
          trailAlways: false,
        })
      }
    }
  }
}
for (const tp of [24, 28, 30]) {
  for (const be of [10, 12]) {
    cfgs.push({
      label: `h90_tp${tp}_be${be}_lk1`,
      sl: 12,
      tp,
      hold: 90,
      bePips: be,
      beLockPips: 1,
      trailPips: 0,
      trailAlways: false,
    })
  }
}

const peakAO = simulate(ao, sigAO, base)
const peakYtd = simulate(ytd, sigYtd, base)
const peakNov = nov.length ? simulate(nov, sigNov, base) : null
console.log('PEAK', { ao: peakAO, ytd: peakYtd, nov: peakNov })
console.log('cfgs', cfgs.length)

type Row = {
  label: string
  cfg: ExitCfg
  ao: ReturnType<typeof simulate>
  ytd: ReturnType<typeof simulate>
  nov: ReturnType<typeof simulate> | null
}
const rows: Row[] = []
for (const cfg of cfgs) {
  rows.push({
    label: cfg.label,
    cfg,
    ao: simulate(ao, sigAO, cfg),
    ytd: simulate(ytd, sigYtd, cfg),
    nov: nov.length ? simulate(nov, sigNov, cfg) : null,
  })
}

const beat = rows
  .filter(
    (r) =>
      r.ao.n >= 50 &&
      r.ao.daily >= peakAO.daily - 0.05 &&
      r.ytd.daily >= peakYtd.daily - 0.05 &&
      (r.nov == null ||
        peakNov == null ||
        r.nov.daily >= peakNov.daily - 0.05),
  )
  .sort(
    (a, b) =>
      b.ytd.daily - a.ytd.daily ||
      (b.nov?.daily ?? 0) - (a.nov?.daily ?? 0) ||
      b.ao.daily - a.ao.daily,
  )

const novHelp = [...rows]
  .filter(
    (r) =>
      r.nov &&
      r.ao.daily >= peakAO.daily - 1.0 &&
      r.ytd.daily >= peakYtd.daily - 0.2,
  )
  .sort(
    (a, b) =>
      b.nov!.daily - a.nov!.daily ||
      b.ytd.daily - a.ytd.daily ||
      b.ao.daily - a.ao.daily,
  )

mkdirSync('backtest/out', { recursive: true })
writeFileSync(
  'backtest/out/peak_exit_search.json',
  JSON.stringify(
    { peakAO, peakYtd, peakNov, topBeat: beat.slice(0, 20), novHelp: novHelp.slice(0, 20) },
    null,
    2,
  ),
)

console.log('\nStrict beat (AO/YTD/Nov all ≥ Peak)')
for (const r of beat.slice(0, 12)) {
  console.log(
    r.label.padEnd(28),
    'AO',
    r.ao.daily,
    'YTD',
    r.ytd.daily,
    'Nov',
    r.nov?.daily,
    r.ao.reasons,
  )
}
console.log('beat', beat.length)

console.log('\nNov help (AO within -1 of Peak)')
for (const r of novHelp.slice(0, 12)) {
  console.log(
    r.label.padEnd(28),
    'AO',
    r.ao.daily,
    'YTD',
    r.ytd.daily,
    'Nov',
    r.nov?.daily,
  )
}
