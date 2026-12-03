/**
 * Parity check: TS runDonchian vs the Python research engine (2026-09 fixture).
 * Run: npx --yes tsx scripts/verify_lab_donchian_parity.ts
 */
import { existsSync, readFileSync } from 'fs'
import type { Candle } from '../src/lib/marketData.ts'
import { LAB_DONCHIAN_SPEC, runDonchian } from '../src/lib/labDonchian.ts'

const DIR = 'backtest/data/duka_desk5'
const files = ['USDJPY_m1_2026aug.json', 'USDJPY_m1_2026sep.json'].map((f) => `${DIR}/${f}`)
for (const f of files) {
  if (!existsSync(f)) {
    console.log(`missing ${f} — run backtest/fetch_desk5_histdata_m1.py first`)
    process.exit(0)
  }
}
const by = new Map<number, Candle>()
for (const f of files) {
  const j = JSON.parse(readFileSync(f, 'utf8'))
  for (const c of Array.isArray(j) ? j : j.candles) {
    by.set(c.time, { time: c.time, open: +c.open, high: +c.high, low: +c.low, close: +c.close, volume: +(c.volume ?? 0) })
  }
}
const candles = [...by.values()].sort((a, b) => a.time - b.time)

const fx = JSON.parse(readFileSync('backtest/out/hf_parity_donchian_2026sep.json', 'utf8'))
const spec = { ...LAB_DONCHIAN_SPEC, dayLossCap: null }
const run = runDonchian(candles, spec)

const sepStart = Date.UTC(2026, 8, 1) / 1000
const sepEnd = Date.UTC(2026, 9, 1) / 1000
const mine = run.trades.filter((t) => t.entryTime >= sepStart && t.entryTime < sepEnd)
const ref: Array<{
  signalTime: number
  side: string
  entry: number
  exit: number
  exitTime: number
  reason: string
  pnlGross: number
}> = fx.trades

let mismatch = 0
const m = new Map(mine.map((t) => [t.signalTime, t]))
for (const r of ref) {
  const t = m.get(r.signalTime)
  if (!t) {
    mismatch++
    if (mismatch <= 5) console.log('MISSING in TS', r.signalTime, r.side)
    continue
  }
  const bad =
    t.side !== r.side ||
    Math.abs(t.entry - r.entry) > 1e-9 ||
    Math.abs(t.exit - r.exit) > 1e-9 ||
    t.exitTime !== r.exitTime ||
    t.reason !== r.reason ||
    Math.abs(t.grossPips - r.pnlGross) > 0.002
  if (bad) {
    mismatch++
    if (mismatch <= 5) console.log('DIFF', JSON.stringify({ ref: r, ts: t }))
  }
}
const extra = mine.filter((t) => !ref.some((r) => r.signalTime === t.signalTime)).length
const grossRef = ref.reduce((s, r) => s + r.pnlGross, 0)
const grossTs = mine.reduce((s, t) => s + t.grossPips, 0)
console.log(`python ${ref.length} trades · ts ${mine.length} trades · mismatches ${mismatch} · extra in ts ${extra}`)
console.log(`gross pips python ${grossRef.toFixed(1)} · ts ${grossTs.toFixed(1)}`)
process.exit(mismatch === 0 && extra === 0 ? 0 : 1)
