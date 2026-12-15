import { describe, expect, it } from 'vitest'
import {
  closeLabJournalTrade,
  labJournalStats,
  makeLabJournalEntry,
  upsertLabJournal,
} from './labJournal'

describe('labJournal', () => {
  it('flags late and after-time-up entries and closes with net pips', () => {
    const open = makeLabJournalEntry({
      side: 'SELL',
      signalTime: 1000,
      actionableAt: 1060,
      entryTime: 1060 + 2000, // after 30m hold from entry bar… use exitBy
      entryPrice: 160.5,
      exitBy: 1060 + 30 * 60,
      holdMin: 30,
      slPips: 12,
      tpPips: 40,
      pip: 0.01,
    })
    expect(open.afterTimeUp).toBe(true)
    expect(open.lateEntry).toBe(true)
    expect(open.status).toBe('open')

    let list = upsertLabJournal([], open)
    list = closeLabJournalTrade(list, open.id, {
      exitTime: open.entryTime + 600,
      exitPrice: 160.3,
      exit: 'MANUAL',
    })
    const t = list[0]!
    expect(t.status).toBe('closed')
    expect(t.netPips).toBeCloseTo(19.8, 6) // SELL 20p gross − 0.2
    const st = labJournalStats(list)
    expect(st.closedN).toBe(1)
    expect(st.afterTimeUpN).toBe(1)
  })
})
