/**
 * Fixed daily cost-aware report (roadmap step 2).
 *
 * Usage:
 *   npx tsx scripts/daily_cost_report.ts
 *   npx tsx scripts/daily_cost_report.ts --fills path/to/kehai-fills.json
 *   npx tsx scripts/daily_cost_report.ts --spread 0.2
 *
 * Always prints the same columns so day-over-day diffs stay meaningful.
 */
import { readFileSync, existsSync } from 'node:fs'

const SPREAD_DEFAULT = 0.2

type FillRow = {
  kind: string
  at: number
  pnlPips?: number
  slipPips?: number
  fillPrice?: number
  pairId?: string
  side?: string
  exit?: string
}

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(name)
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1]
  return fallback
}

function jstDay(ms: number): string {
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' })
}

function loadFills(path?: string): FillRow[] {
  if (path && existsSync(path)) {
    return JSON.parse(readFileSync(path, 'utf8')) as FillRow[]
  }
  // Demo fixture: empty → still print header + zero day
  return []
}

function main() {
  const spread = Number(arg('--spread', String(SPREAD_DEFAULT))) || SPREAD_DEFAULT
  const fillsPath = arg('--fills')
  const fills = loadFills(fillsPath)
  const exits = fills.filter((f) => f.kind === 'EXIT')

  type Day = {
    day: string
    n: number
    gross: number
    slip: number
    spreadCost: number
    net: number
    brokerFills: number
  }
  const map = new Map<string, Day>()

  for (const f of exits) {
    const day = jstDay(f.at)
    const cur = map.get(day) ?? {
      day,
      n: 0,
      gross: 0,
      slip: 0,
      spreadCost: 0,
      net: 0,
      brokerFills: 0,
    }
    const pnl = f.pnlPips ?? 0
    const slip = f.slipPips ?? 0
    // Round-trip spread cost model (entry+exit ≈ 1× displayed spread for scalp).
    const spreadCost = spread
    cur.n += 1
    cur.gross += pnl + slip
    cur.slip += slip
    cur.spreadCost += spreadCost
    cur.net += pnl - spreadCost
    if (f.fillPrice != null) cur.brokerFills += 1
    map.set(day, cur)
  }

  const days = [...map.values()].sort((a, b) => (a.day < b.day ? 1 : -1))
  const today = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Tokyo',
  })

  console.log('# KEHAI daily cost report')
  console.log(`# asof_jst=${today} spread_model=${spread}p fills=${fillsPath ?? '(none)'}`)
  console.log(
    ['day', 'trades', 'gross_pips', 'slip_pips', 'spread_cost', 'net_pips', 'broker_fill_n'].join(
      '\t',
    ),
  )

  if (days.length === 0) {
    console.log([today, 0, 0, 0, 0, 0, 0].join('\t'))
    console.log('# tip: export 約定ログ JSON from the desk, then --fills that file')
    return
  }

  for (const d of days) {
    console.log(
      [
        d.day,
        d.n,
        round1(d.gross),
        round1(d.slip),
        round1(d.spreadCost),
        round1(d.net),
        d.brokerFills,
      ].join('\t'),
    )
  }

  const tot = days.reduce(
    (a, d) => ({
      n: a.n + d.n,
      gross: a.gross + d.gross,
      slip: a.slip + d.slip,
      spreadCost: a.spreadCost + d.spreadCost,
      net: a.net + d.net,
      brokerFills: a.brokerFills + d.brokerFills,
    }),
    { n: 0, gross: 0, slip: 0, spreadCost: 0, net: 0, brokerFills: 0 },
  )
  console.log(
    [
      'TOTAL',
      tot.n,
      round1(tot.gross),
      round1(tot.slip),
      round1(tot.spreadCost),
      round1(tot.net),
      tot.brokerFills,
    ].join('\t'),
  )
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

main()
