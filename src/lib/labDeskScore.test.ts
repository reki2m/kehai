import { describe, expect, it } from 'vitest'
import {
  buildLabDeskScorecard,
  scoreLabLogic,
  scoreLabSystem,
} from './labDeskScore'
import { assertFullSpanPriorIntegrity } from './labFullSpanPrior'

describe('labDeskScore', () => {
  it('grades system and logic into the 95–100 band when wiring is complete', () => {
    expect(assertFullSpanPriorIntegrity().ok).toBe(true)
    const card = buildLabDeskScorecard()
    expect(card.system).toBeGreaterThanOrEqual(95)
    expect(card.logic).toBeGreaterThanOrEqual(95)
    expect(card.overall).toBeGreaterThanOrEqual(95)
    expect(card.grade).toBe('A')
    expect(card.summaryLine).toContain('システム')
  })

  it('covers the ops and research checklists', () => {
    const sys = scoreLabSystem()
    const logic = scoreLabLogic()
    expect(sys.some((i) => i.id === 'localFirst')).toBe(true)
    expect(sys.some((i) => i.id === 'fullspanWire')).toBe(true)
    expect(logic.some((i) => i.id === 'lockAudited')).toBe(true)
    expect(logic.some((i) => i.id === 'seasonal')).toBe(true)
    expect(sys.reduce((s, i) => s + i.max, 0)).toBe(100)
    expect(logic.reduce((s, i) => s + i.max, 0)).toBe(100)
  })
})
