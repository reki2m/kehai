import { describe, expect, it } from 'vitest'
import { evaluateSlip } from './slipGuard'
import type { ClosedTrade, SessionStatsState } from './sessionStats'

function mk(slip: number, i: number): ClosedTrade {
  return {
    id: String(i),
    openedAt: 1,
    closedAt: Date.now() - i * 1000,
    session: 'london',
    side: 'BUY',
    expectedEntry: 150,
    slipPips: slip,
    pnlPips: 1,
    exit: 'TP',
    pairId: 'USDJPY',
    actualEntry: 150.01,
  }
}

describe('evaluateSlip', () => {
  it('unknown without samples', () => {
    const s = evaluateSlip({
      open: null,
      closed: [],
      disabledSessions: [],
    })
    expect(s.level).toBe('unknown')
    expect(s.blocksEntry).toBe(false)
  })

  it('warns then blocks on high avg', () => {
    const base: SessionStatsState = {
      open: null,
      closed: [],
      disabledSessions: [],
    }
    const warn = evaluateSlip({
      ...base,
      closed: Array.from({ length: 8 }, (_, i) => mk(0.4, i)),
    })
    expect(warn.level).toBe('warn')
    expect(warn.blocksEntry).toBe(false)

    const block = evaluateSlip({
      ...base,
      closed: Array.from({ length: 8 }, (_, i) => mk(0.7, i)),
    })
    expect(block.level).toBe('block')
    expect(block.blocksEntry).toBe(true)
  })
})
