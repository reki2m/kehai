import { describe, expect, it } from 'vitest'
import {
  acceptShadowProposal,
  listShadowJournalProposals,
  syncJournalFromShadow,
} from './labJournalSync'
import { makeLabJournalEntry, upsertLabJournal } from './labJournal'
import type { LabManualEntry } from './labManual'
import type { LedgerTrade } from './shadowLedger'

function shadow(partial: Partial<LedgerTrade> & Pick<LedgerTrade, 'entryTime'>): LedgerTrade {
  return {
    id: `lab-donchian:${partial.entryTime}`,
    source: 'lab-donchian',
    pairId: 'USDJPY',
    side: 'BUY',
    exitTime: partial.entryTime + 600,
    netPips: 5.5,
    reason: 'TP',
    signalTime: partial.entryTime - 60,
    entry: 150,
    exit: 150.4,
    ...partial,
  }
}

describe('labJournalSync', () => {
  it('auto-closes an open journal when shadow exits the same signal', () => {
    const open = makeLabJournalEntry({
      side: 'BUY',
      signalTime: 1000,
      actionableAt: 1060,
      entryTime: 1070,
      entryPrice: 150,
      exitBy: 1060 + 30 * 60,
      holdMin: 30,
      slPips: 12,
      tpPips: 40,
      pip: 0.01,
    })
    const s = shadow({
      side: 'BUY',
      signalTime: 1000,
      entryTime: 1060,
      exitTime: 2000,
      reason: 'TIME',
      netPips: -1.2,
      entry: 150,
      exit: 149.9,
    })
    const r = syncJournalFromShadow([open], [s], [])
    expect(r.autoClosed).toBe(1)
    expect(r.journal[0]!.status).toBe('closed')
    expect(r.journal[0]!.exit).toBe('TIME')
    expect(r.journal[0]!.note).toContain('自動決済')
  })

  it('auto-records when 入った matches a shadow close', () => {
    const manual: LabManualEntry[] = [
      {
        id: '1000',
        signalTime: 1000,
        side: 'SELL',
        refPrice: 160,
        actionableAt: 1060,
        ackAt: 1070,
        fillPrice: 160.1,
        pip: 0.01,
      },
    ]
    const s = shadow({
      side: 'SELL',
      signalTime: 1000,
      entryTime: 1060,
      reason: 'SL',
      netPips: -12.2,
      entry: 160.1,
      exit: 160.222,
    })
    const r = syncJournalFromShadow([], [s], manual)
    expect(r.autoRecorded).toBe(1)
    expect(r.journal).toHaveLength(1)
    expect(r.journal[0]!.status).toBe('closed')
    expect(r.journal[0]!.note).toContain('入った連動')
  })

  it('lists proposals and accepts one-tap shadow mirror', () => {
    const s = shadow({ entryTime: 5000, signalTime: 4940, netPips: 8 })
    expect(listShadowJournalProposals([], [s])).toHaveLength(1)
    const next = acceptShadowProposal([], s)
    expect(next).toHaveLength(1)
    expect(next[0]!.note).toContain('影どおり')
    expect(listShadowJournalProposals(next, [s])).toHaveLength(0)
  })

  it('does not duplicate when journal already has the signal', () => {
    const s = shadow({ entryTime: 3000, signalTime: 2940 })
    let j = acceptShadowProposal([], s)
    j = upsertLabJournal(j, j[0]!)
    const r = syncJournalFromShadow(j, [s], [])
    expect(r.changed).toBe(false)
    expect(r.journal).toHaveLength(1)
  })
})
