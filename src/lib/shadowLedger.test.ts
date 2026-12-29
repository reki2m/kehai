import { describe, expect, it } from 'vitest'
import {
  dailyRollup,
  dailySeries,
  netAtCost,
  strategyHealth,
  trailingNet,
  emptySigLedger,
  rollupWindows,
  stepSigLedger,
  replaceTradesFrom,
  upsertTrades,
  type LedgerTrade,
  type SigRowInput,
} from './shadowLedger'
import type { Candle } from './marketData'

const NOW = Date.UTC(2026, 11, 3, 3, 0, 0) // 2026-12-03 12:00 JST
const nowSec = NOW / 1000

function tr(id: string, exitSec: number, net: number): LedgerTrade {
  return {
    id,
    source: 'lab-donchian',
    pairId: 'USDJPY',
    side: 'BUY',
    entryTime: exitSec - 600,
    exitTime: exitSec,
    netPips: net,
    reason: 'TIME',
  }
}

describe('rollupWindows', () => {
  it('splits today / this month / all by JST exit time', () => {
    const trades = [
      tr('a', nowSec - 3600, 5), // today
      tr('b', nowSec - 3600 * 2, -2), // today
      tr('c', nowSec - 86400 * 2, 10), // same month, earlier day
      tr('d', nowSec - 86400 * 40, 7), // previous month
    ]
    const r = rollupWindows(trades, NOW)
    expect(r.dayKey).toBe('2026-12-03')
    expect(r.monthKey).toBe('2026-12')
    expect(r.today).toMatchObject({ n: 2, netPips: 3, wins: 1, winRate: 50 })
    expect(r.month.netPips).toBe(13)
    expect(r.all.n).toBe(4)
  })

  it('uses JST midnight, not UTC', () => {
    // 2026-12-02 16:30 UTC = 2026-12-03 01:30 JST -> today
    const t = tr('x', Date.UTC(2026, 11, 2, 16, 30) / 1000, 4)
    expect(rollupWindows([t], NOW).today.n).toBe(1)
  })
})

describe('upsertTrades / dailySeries', () => {
  it('replaces by id and keeps order', () => {
    const a = tr('1', 100, 1)
    const b = tr('2', 200, 2)
    const out = upsertTrades([a, b], [{ ...a, netPips: 9 }])
    expect(out.map((t) => t.id)).toEqual(['1', '2'])
    expect(out[0]!.netPips).toBe(9)
  })

  it('replaceTradesFrom drops covered ghosts and keeps older exits', () => {
    const old = tr('old', 50, 4)
    const ghost = tr('ghost', 150, 99)
    const fresh = tr('fresh', 180, 3)
    const out = replaceTradesFrom([old, ghost], [fresh], 100)
    expect(out.map((t) => t.id)).toEqual(['old', 'fresh'])
  })

  it('lists the last N JST days including empty ones', () => {
    const s = dailySeries([tr('a', nowSec - 60, 5)], 3, NOW)
    expect(s).toHaveLength(3)
    expect(s[2]).toMatchObject({ day: '2026-12-03', net: 5, n: 1 })
    expect(s[0]!.n).toBe(0)
  })

  it('dailyRollup includes win rate per JST day', () => {
    const rows = dailyRollup(
      [tr('a', nowSec - 60, 5), tr('b', nowSec - 120, -2)],
      1,
      NOW,
    )
    expect(rows[0]).toMatchObject({
      day: '2026-12-03',
      n: 2,
      wins: 1,
      winRate: 50,
      net: 3,
    })
  })
})

describe('desk GO tracker (entry independent)', () => {
  const T = 1_790_000_000
  function bars(list: Array<[number, number, number, number]>): Candle[] {
    return list.map(([o, h, l, c], i) => ({ time: T + 60 + i * 60, open: o, high: h, low: l, close: c, volume: 0 }))
  }
  const base = (over: Partial<SigRowInput>): SigRowInput => ({
    pairId: 'USDJPY',
    action: 'BUY',
    barTime: T,
    entryPrice: 150.0,
    mid: 150.0,
    stopPrice: 149.88,
    takeProfitPrice: 150.24,
    slPips: 12,
    tpPips: 24,
    maxHold: 5,
    bars: [],
    ...over,
  })

  it('opens once per GO bar and closes on TP with net = gross - spread', () => {
    let s = stepSigLedger(emptySigLedger(), [base({})])
    expect(s.open.USDJPY).toBeDefined()
    // same GO seen again does not re-open
    s = stepSigLedger(s, [base({})])
    expect(Object.keys(s.open)).toHaveLength(1)
    s = stepSigLedger(s, [
      base({ action: 'WAIT', bars: bars([[150.0, 150.3, 149.99, 150.25]]) }),
    ])
    expect(s.open.USDJPY).toBeUndefined()
    expect(s.closed).toHaveLength(1)
    expect(s.closed[0]).toMatchObject({ reason: 'TP', source: 'desk-go' })
    expect(s.closed[0]!.netPips).toBeCloseTo(24 - 0.2, 1)
  })

  it('stop and time exits are tracked without any manual entry', () => {
    let s = stepSigLedger(emptySigLedger(), [base({ action: 'SELL', stopPrice: 150.12, takeProfitPrice: 149.76 })])
    s = stepSigLedger(s, [
      base({ action: 'WAIT', bars: bars([[150.0, 150.2, 149.99, 150.1]]) }),
    ])
    expect(s.closed[0]).toMatchObject({ reason: 'SL', side: 'SELL' })
    expect(s.closed[0]!.netPips).toBeLessThan(0)

    let t = stepSigLedger(emptySigLedger(), [base({})])
    const flat = Array.from({ length: 6 }, () => [150.0, 150.02, 149.98, 150.01] as [number, number, number, number])
    t = stepSigLedger(t, [base({ action: 'WAIT', bars: bars(flat) })])
    expect(t.closed[0]!.reason).toBe('TIME')
  })

  it('a new GO bar after the previous trade closed opens a new trade', () => {
    let s = stepSigLedger(emptySigLedger(), [base({})])
    s = stepSigLedger(s, [base({ action: 'WAIT', bars: bars([[150, 150.3, 149.99, 150.25]]) })])
    s = stepSigLedger(s, [base({ barTime: T + 600 })])
    expect(s.open.USDJPY).toBeDefined()
    expect(s.closed).toHaveLength(1)
  })
})

describe('strategy health (advisory)', () => {
  it('trailing window is rolling and classifies the level', () => {
    const mk = (id: string, ago: number, net: number) => tr(id, nowSec - ago * 86400, net)
    const ok = [mk('a', 1, -100), mk('b', 12, -400)] // old loss is outside the 10d window
    expect(trailingNet(ok, 10, NOW)).toEqual({ net: -100, n: 1 })
    expect(strategyHealth(ok, NOW).level).toBe('ok')
    expect(strategyHealth([mk('c', 2, -160)], NOW).level).toBe('warn')
    expect(strategyHealth([mk('d', 2, -140), mk('e', 3, -120)], NOW).level).toBe('stop')
  })
})

describe('netAtCost', () => {
  it('subtracts the extra cost per trade', () => {
    expect(netAtCost({ n: 10, wins: 6, netPips: 12, winRate: 60 }, 0.3)).toBe(9)
    expect(netAtCost({ n: 0, wins: 0, netPips: 0, winRate: 0 }, 0.3)).toBe(0)
  })
})
