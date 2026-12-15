import { describe, expect, it } from 'vitest'
import {
  labPairFleet,
  labProductionFleet,
  labResearchFleet,
} from './labPairFleet'

describe('labPairFleet', () => {
  it('promotes only holdout-gated strategies to production', () => {
    const prod = labProductionFleet()
    expect(prod.some((s) => s.id === 'usdjpy-donchian-fade')).toBe(true)
    expect(prod.some((s) => s.id === 'eurjpy-slot-450')).toBe(true)
    expect(prod.every((s) => s.status === 'production')).toBe(true)
    expect(prod.filter((s) => s.liveEngine === 'donchian')).toHaveLength(1)
  })

  it('keeps failed pairs in research quarantine', () => {
    const research = labResearchFleet()
    expect(research.some((s) => s.pairId === 'GBPJPY')).toBe(true)
    expect(research.some((s) => s.pairId === 'EURUSD')).toBe(true)
    expect(research.some((s) => s.label.includes('ドンチャン'))).toBe(true)
    expect(research.every((s) => s.status === 'research')).toBe(true)
    expect(research.every((s) => s.liveEngine === 'none')).toBe(true)
  })

  it('lists production before research in full fleet', () => {
    const all = labPairFleet()
    const firstResearch = all.findIndex((s) => s.status === 'research')
    const lastProd = [...all]
      .map((s, i) => (s.status === 'production' ? i : -1))
      .filter((i) => i >= 0)
      .pop()
    expect(firstResearch).toBeGreaterThan(lastProd ?? -1)
  })
})
