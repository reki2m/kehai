import { describe, expect, it } from 'vitest'
import {
  buildLabCloudBundle,
  mergeLabCloudBundle,
  mergeLabJournals,
  parseLabCloudBundle,
} from './labCloudSync'
import { defaultLabCore } from './labCoreStore'
import { defaultLabLearn } from './labLearn'
import { makeLabJournalEntry } from './labJournal'

describe('labCloudSync', () => {
  it('round-trips bundle parse', () => {
    const open = makeLabJournalEntry({
      side: 'BUY',
      signalTime: 1,
      actionableAt: 61,
      entryTime: 70,
      entryPrice: 150,
      exitBy: 61 + 1800,
      holdMin: 30,
      slPips: 12,
      tpPips: 40,
      pip: 0.01,
    })
    const b = buildLabCloudBundle({
      journal: [open],
      learn: defaultLabLearn(),
      core: defaultLabCore(),
      at: 1000,
    })
    const p = parseLabCloudBundle(JSON.parse(JSON.stringify(b)))
    expect(p.ok).toBe(true)
    if (p.ok) expect(p.data.journal).toHaveLength(1)
  })

  it('merges journals preferring closed remote', () => {
    const open = makeLabJournalEntry({
      side: 'SELL',
      signalTime: 10,
      actionableAt: 70,
      entryTime: 80,
      entryPrice: 160,
      exitBy: 70 + 1800,
      holdMin: 30,
      slPips: 12,
      tpPips: 40,
      pip: 0.01,
    })
    const closed = {
      ...open,
      status: 'closed' as const,
      exitTime: 200,
      exitPrice: 159.5,
      exit: 'TP' as const,
      netPips: 49.8,
    }
    const merged = mergeLabJournals([open], [closed])
    expect(merged).toHaveLength(1)
    expect(merged[0]!.status).toBe('closed')
  })

  it('merges bundles by newer learn/core', () => {
    const local = buildLabCloudBundle({
      journal: [],
      learn: { ...defaultLabLearn(), updatedAt: 1, mode: 'normal' },
      core: { ...defaultLabCore(), updatedAt: 1 },
      at: 1,
    })
    const remote = buildLabCloudBundle({
      journal: [],
      learn: {
        ...defaultLabLearn(),
        updatedAt: 9,
        mode: 'defend',
        lessons: ['remote'],
      },
      core: {
        ...defaultLabCore(),
        updatedAt: 9,
        delta: { ...defaultLabCore().delta, cool: 45 },
      },
      at: 9,
    })
    const m = mergeLabCloudBundle(local, remote)
    expect(m.learn.mode).toBe('defend')
    expect(m.core.delta.cool).toBe(45)
  })
})
