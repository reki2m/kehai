import { describe, expect, it } from 'vitest'
import { LAB_DONCHIAN_SPEC } from './labDonchian'
import { applyLabLearn, defaultLabLearn, learnLab } from './labLearn'
import {
  closeLabJournalTrade,
  makeLabJournalEntry,
  upsertLabJournal,
} from './labJournal'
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
    exitPrice: 150 + (net + 0.2) * 0.01,
    exit: 'MANUAL',
  })
  return list[0]!
}

function shadowTrade(
  exitSec: number,
  net: number,
  i: number,
): LedgerTrade {
  return {
    id: `s${i}`,
    source: 'lab-donchian',
    pairId: 'USDJPY',
    side: 'BUY',
    entryTime: exitSec - 60,
    exitTime: exitSec,
    netPips: net,
    reason: 'SL',
  }
}

describe('labLearn', () => {
  it('keeps locked core and can tighten dayLossCap when manual EV is bad', () => {
    const journal = Array.from({ length: 10 }, (_, i) => closedLate(-3, i))
    const o = learnLab({ journal, shadow: [], nowMs: Date.now() })
    expect(o.pauseNewSignals).toBe(true)
    expect(o.mode).toBe('defend')
    expect(o.pauseReason).toMatch(/手動EV/)
    expect(o.resumeHint).toBeTruthy()
    const spec = applyLabLearn(LAB_DONCHIAN_SPEC, o)
    expect(spec.n).toBe(LAB_DONCHIAN_SPEC.n)
    expect(spec.sl).toBe(LAB_DONCHIAN_SPEC.sl)
    expect(spec.tp).toBe(LAB_DONCHIAN_SPEC.tp)
    expect(spec.dayLossCap).toBeLessThanOrEqual(LAB_DONCHIAN_SPEC.dayLossCap!)
  })

  it('default overlay matches locked standby', () => {
    expect(defaultLabLearn().standbyPips).toBe(LAB_DONCHIAN_SPEC.standbyPips)
    expect(defaultLabLearn().lessons.some((l) => l.includes('2020-26'))).toBe(
      true,
    )
  })

  it('applies 2020-26 seasonal prior in August (soft day-cap)', () => {
    // 2026-08-10 15:00 JST = 2026-08-10 06:00 UTC
    const now = Date.UTC(2026, 7, 10, 6, 0, 0)
    const o = learnLab({ journal: [], shadow: [], nowMs: now })
    expect(o.mode).toBe('defend')
    expect(o.dayLossCap).toBeLessThanOrEqual(64)
    expect(o.lessons.some((l) => l.includes('季節弱月'))).toBe(true)
    expect(o.pauseNewSignals).toBe(false)
  })

  it('pauses new signals when shadow today hits dayLossCap', () => {
    const now = Date.UTC(2026, 11, 15, 6, 0, 0)
    const exitBase = Math.floor(now / 1000) - 1800
    const shadow = Array.from({ length: 8 }, (_, i) =>
      shadowTrade(exitBase + i * 60, -12.2, i),
    )
    const o = learnLab({ journal: [], shadow, nowMs: now })
    expect(o.pauseNewSignals).toBe(true)
    expect(o.mode).toBe('defend')
    expect(o.pauseReason).toMatch(/日次上限/)
    expect(o.resumeHint).toMatch(/JST翌日/)
  })

  it('soft-defends at month −50 without requiring −80', () => {
    const now = Date.UTC(2026, 11, 15, 6, 0, 0)
    const exitBase = Math.floor(now / 1000) - 86400 * 5
    const shadow = Array.from({ length: 12 }, (_, i) =>
      shadowTrade(exitBase + i * 3600, -5, i),
    )
    const o = learnLab({ journal: [], shadow, nowMs: now })
    expect(o.mode).toBe('defend')
    expect(o.dayLossCap).toBeLessThanOrEqual(64)
    expect(o.lessons.some((l) => l.includes('先に締める'))).toBe(true)
  })

  it('resumes pause when last 3 JST days are net positive', () => {
    const now = Date.UTC(2026, 11, 15, 6, 0, 0)
    const nowSec = Math.floor(now / 1000)
    // Bad journal EV would pause, but 3-day shadow recovery clears it.
    const journal = Array.from({ length: 10 }, (_, i) => closedLate(-3, i))
    const shadow: LedgerTrade[] = []
    for (let d = 0; d < 3; d++) {
      for (let i = 0; i < 3; i++) {
        shadow.push(
          shadowTrade(nowSec - d * 86400 - i * 600, 4, d * 10 + i),
        )
      }
    }
    const o = learnLab({
      journal,
      shadow,
      nowMs: now,
      prev: {
        ...defaultLabLearn(),
        pauseNewSignals: true,
        pausedAtDay: '2026-12-14',
        pauseReason: '手動EV',
      },
    })
    expect(o.pauseNewSignals).toBe(false)
    expect(o.lessons.some((l) => l.includes('通知再開'))).toBe(true)
  })
})
