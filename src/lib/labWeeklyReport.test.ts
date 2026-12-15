import { describe, expect, it } from 'vitest'
import { buildLabWeeklyReport, jstWeekRange } from './labWeeklyReport'
import { makeLabJournalEntry, closeLabJournalTrade, upsertLabJournal } from './labJournal'
import type { LedgerTrade } from './shadowLedger'

// Wednesday 2026-12-16 12:00 JST = 2026-12-16 03:00 UTC
const NOW = Date.UTC(2026, 11, 16, 3, 0, 0)

describe('jstWeekRange', () => {
  it('starts Monday JST for mid-week now', () => {
    const w = jstWeekRange(NOW)
    expect(w.fromDay).toBe('2026-12-14') // Monday
    expect(w.toDay).toBe('2026-12-20')
    expect(w.weekKey).toMatch(/^2026-W/)
  })
})

describe('buildLabWeeklyReport', () => {
  it('compares shadow vs fill and tags late / after-time-up', () => {
    const from = jstWeekRange(NOW).fromSec
    const shadow: LedgerTrade[] = [
      {
        id: 's1',
        source: 'lab-donchian',
        pairId: 'USDJPY',
        side: 'BUY',
        signalTime: from + 3600,
        entryTime: from + 3660,
        exitTime: from + 5000,
        entry: 150,
        exit: 150.2,
        netPips: 19.8,
        reason: 'TP',
      },
      {
        id: 's2',
        source: 'lab-donchian',
        pairId: 'USDJPY',
        side: 'SELL',
        signalTime: from + 8000,
        entryTime: from + 8060,
        exitTime: from + 9000,
        entry: 151,
        exit: 151.12,
        netPips: -12.2,
        reason: 'SL',
      },
    ]

    let late = makeLabJournalEntry({
      side: 'BUY',
      signalTime: from + 3600,
      actionableAt: from + 3660,
      entryTime: from + 3660 + 200, // late (>60s)
      entryPrice: 150.05,
      exitBy: from + 3660 + 1800,
      holdMin: 30,
      slPips: 12,
      tpPips: 40,
      pip: 0.01,
    })
    let list = upsertLabJournal([], late)
    list = closeLabJournalTrade(list, late.id, {
      exitTime: from + 5000,
      exitPrice: 150.2,
      exit: 'TP',
    })

    let after = makeLabJournalEntry({
      side: 'SELL',
      signalTime: from + 8000,
      actionableAt: from + 8060,
      entryTime: from + 8060 + 2000, // after time-up
      entryPrice: 151,
      exitBy: from + 8060 + 1800,
      holdMin: 30,
      slPips: 12,
      tpPips: 40,
      pip: 0.01,
    })
    list = upsertLabJournal(list, after)
    list = closeLabJournalTrade(list, after.id, {
      exitTime: from + 10000,
      exitPrice: 151.2,
      exit: 'MANUAL',
    })

    const r = buildLabWeeklyReport({
      shadow,
      journal: list,
      nowMs: NOW,
    })
    expect(r.shadow.n).toBe(2)
    expect(r.shadow.net).toBeCloseTo(7.6, 5)
    expect(r.fill.n).toBe(2)
    expect(r.late.n).toBe(1)
    expect(r.afterTimeUp.n).toBe(1)
    expect(r.gapPips).toBe(Math.round((r.fill.net - r.shadow.net) * 10) / 10)
    expect(r.lessons.length).toBeGreaterThan(0)
  })
})
