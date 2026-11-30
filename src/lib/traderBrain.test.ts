import { describe, expect, it } from 'vitest'
import { defaultBrain, learn } from './traderBrain'
import type { ClosedTrade, SessionStatsState } from './sessionStats'

function closed(pnl: number, i: number): ClosedTrade {
  return {
    id: `t${i}`,
    openedAt: Date.now() - i * 3_600_000,
    closedAt: Date.now() - i * 3_600_000 + 60_000,
    session: 'london',
    side: 'BUY',
    expectedEntry: 150,
    slipPips: 0,
    pnlPips: pnl,
    exit: 'OTHER',
    pairId: 'USDJPY',
  }
}

function stats(trades: ClosedTrade[]): SessionStatsState {
  return {
    open: null,
    closed: trades,
    disabledSessions: [],
  }
}

describe('learn day-count governor', () => {
  it('keeps unlimited day fills in normal mode', () => {
    const next = learn(
      {
        stats: stats([closed(5, 1), closed(-3, 2)]),
        atrPips: 1.8,
      },
      defaultBrain(),
    )
    expect(next.policy.mode).toBe('normal')
    expect(next.policy.maxTradesPerDay).toBe(0)
  })

  it('soft-caps day fills only in defend streak', () => {
    // Three small losses → streak defend, but not daily-loss pause (−12).
    const losses = [0, 1, 2].map((i) => closed(-3, i))
    const next = learn(
      {
        stats: stats(losses),
        atrPips: 1.8,
      },
      defaultBrain(),
    )
    expect(next.policy.mode).toBe('defend')
    expect(next.policy.maxTradesPerDay).toBe(2)
    expect(next.policy.entryCooldownBars).toBeGreaterThanOrEqual(30)
  })
})
