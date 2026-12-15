import { describe, expect, it } from 'vitest'
import { LAB_DONCHIAN_SPEC } from './labDonchian'
import { applyLabLearn, defaultLabLearn, learnLab } from './labLearn'
import { makeLabJournalEntry, closeLabJournalTrade, upsertLabJournal } from './labJournal'
import type { LedgerTrade } from './shadowLedger'

function closedLate(net: number, i: number) {
  let t = makeLabJournalEntry({
    side: 'BUY',
    signalTime: 1000 + i,
    actionableAt: 1060 + i,
    entryTime: 1060 + i + 2000,
    entryPrice: 150,
    exitBy: 1060 + i + 30 * 60,
    holdMin: 30,
    slPips: 12,
    tpPips: 40,
    pip: 0.01,
  })
  let list = upsertLabJournal([], t)
  list = closeLabJournalTrade(list, t.id, {
    exitTime: t.entryTime + 100,
    exitPrice: 150 + (net + 0.2) * 0.01, // BUY: gross = net+0.2
    exit: 'MANUAL',
  })
  return list[0]!
}

describe('labLearn', () => {
  it('keeps locked core and can tighten dayLossCap when manual EV is bad', () => {
    const journal = Array.from({ length: 10 }, (_, i) => closedLate(-3, i))
    const shadow: LedgerTrade[] = []
    const o = learnLab({ journal, shadow, nowMs: Date.now() })
    expect(o.pauseNewSignals).toBe(true)
    expect(o.mode).toBe('defend')
    const spec = applyLabLearn(LAB_DONCHIAN_SPEC, o)
    expect(spec.n).toBe(LAB_DONCHIAN_SPEC.n)
    expect(spec.sl).toBe(LAB_DONCHIAN_SPEC.sl)
    expect(spec.tp).toBe(LAB_DONCHIAN_SPEC.tp)
    expect(spec.dayLossCap).toBeLessThanOrEqual(LAB_DONCHIAN_SPEC.dayLossCap!)
  })

  it('default overlay matches locked standby', () => {
    expect(defaultLabLearn().standbyPips).toBe(LAB_DONCHIAN_SPEC.standbyPips)
  })

  it('pauses new signals when shadow today hits dayLossCap', () => {
    const now = Date.UTC(2026, 11, 15, 6, 0, 0) // JST 15:00
    const exitBase = Math.floor(now / 1000) - 1800
    const shadow: LedgerTrade[] = Array.from({ length: 8 }, (_, i) => ({
      id: `s${i}`,
      source: 'lab-donchian' as const,
      pairId: 'USDJPY',
      side: 'BUY' as const,
      entryTime: exitBase + i * 60 - 60,
      exitTime: exitBase + i * 60,
      netPips: -12.2,
      reason: 'SL',
    }))
    const o = learnLab({ journal: [], shadow, nowMs: now })
    expect(o.pauseNewSignals).toBe(true)
    expect(o.mode).toBe('defend')
    expect(o.lessons.some((l) => l.includes('本日影'))).toBe(true)
  })
})
