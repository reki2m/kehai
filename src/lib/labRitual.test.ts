import { describe, expect, it } from 'vitest'
import {
  buildMorningChecklist,
  buildWeekendReview,
  jstWeekday,
  labRitualMode,
} from './labRitual'
import { defaultLabLearn } from './labLearn'
import { defaultLabCore } from './labCoreStore'
import type { LedgerTrade } from './shadowLedger'

const syncMeta = {
  lastPushAt: null as number | null,
  lastPullAt: null as number | null,
  lastError: null as string | null,
  auto: true,
}

describe('labRitual', () => {
  it('switches morning vs weekend by JST weekday', () => {
    // Wed 2026-12-16 12:00 JST
    const wed = Date.UTC(2026, 11, 16, 3, 0, 0)
    expect(jstWeekday(wed)).toBe(3)
    expect(labRitualMode(wed)).toBe('morning')
    // Sat 2026-12-19 12:00 JST
    const sat = Date.UTC(2026, 11, 19, 3, 0, 0)
    expect(labRitualMode(sat)).toBe('weekend')
  })

  it('flags lag / day cap / defend in morning checklist', () => {
    const now = Date.UTC(2026, 11, 16, 3, 0, 0)
    const nowSec = Math.floor(now / 1000)
    const shadow: LedgerTrade[] = Array.from({ length: 5 }, (_, i) => ({
      id: `t${i}`,
      source: 'lab-donchian',
      pairId: 'USDJPY',
      side: 'BUY',
      entryTime: nowSec - 600,
      exitTime: nowSec - 60,
      netPips: -20,
      reason: 'SL',
    }))
    const learn = {
      ...defaultLabLearn(),
      pauseNewSignals: true,
      pauseReason: '日次上限',
      dayLossCap: 96,
      mode: 'defend' as const,
    }
    const r = buildMorningChecklist({
      shadow,
      learn,
      syncMeta,
      liveLagSec: 40,
      nowMs: now,
    })
    expect(r.items).toHaveLength(4)
    expect(r.items.find((i) => i.id === 'sync')?.level).toBe('ok')
    expect(r.items.find((i) => i.id === 'sync')?.detail).toMatch(/ローカル/)
    expect(r.items.find((i) => i.id === 'lag')?.level).toBe('ng')
    expect(r.items.find((i) => i.id === 'defend')?.level).toBe('ng')
    expect(r.items.find((i) => i.id === 'dayCap')?.level).toBe('ng')
    expect(r.allOk).toBe(false)
  })

  it('builds a one-screen weekend review', () => {
    const now = Date.UTC(2026, 11, 19, 3, 0, 0)
    const review = buildWeekendReview({
      shadow: [],
      journal: [],
      manual: [],
      learn: defaultLabLearn(),
      core: defaultLabCore(),
      syncMeta,
      liveLagSec: 5,
      nowMs: now,
    })
    expect(review.mode).toBe('weekend')
    expect(review.week.weekKey).toMatch(/^2026-W/)
    expect(review.headlines.length).toBeGreaterThan(0)
    expect(review.coreSummary).toContain('N')
  })
})
