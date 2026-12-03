import { describe, it, expect } from 'vitest'
import {
  buildLearnExport,
  parseLearnExport,
  serializeLearnExport,
} from './learnExport'
import { defaultBrain } from './traderBrain'

describe('learnExport round-trip', () => {
  it('builds and parses back', () => {
    const brain = defaultBrain()
    brain.policy.rollingNet = 12.5
    const exp = buildLearnExport({
      brain,
      journal: [{ id: 'x', at: 1, kind: 'note', text: 'hi' }],
      stats: { open: null, closed: [], disabledSessions: [] },
      at: 0,
    })
    const parsed = parseLearnExport(serializeLearnExport(exp))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.data.counts).toEqual({ journal: 1, closed: 0, open: 0 })
      expect(parsed.data.brain.policy.rollingNet).toBe(12.5)
      expect(parsed.data.journal[0]?.text).toBe('hi')
    }
  })

  it('rejects non-kehai json', () => {
    const r = parseLearnExport('{"foo":1}')
    expect(r.ok).toBe(false)
  })

  it('rejects invalid json', () => {
    expect(parseLearnExport('nope{').ok).toBe(false)
  })
})
