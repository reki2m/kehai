import { describe, expect, it } from 'vitest'
import {
  evaluateFreshness,
  QUOTE_DEAD_SEC,
  QUOTE_STALE_SEC,
} from './liveFreshness'

describe('evaluateFreshness', () => {
  const now = Date.now()

  it('ok when quote is fresh', () => {
    const s = evaluateFreshness({
      nowMs: now,
      lastQuoteAtMs: now - 3000,
      metaFetchedAtSec: now / 1000 - 30,
    })
    expect(s.level).toBe('ok')
    expect(s.blocksEntry).toBe(false)
  })

  it('blocks when quote stale/dead', () => {
    expect(
      evaluateFreshness({
        nowMs: now,
        lastQuoteAtMs: now - (QUOTE_STALE_SEC + 1) * 1000,
        metaFetchedAtSec: null,
      }).blocksEntry,
    ).toBe(true)
    expect(
      evaluateFreshness({
        nowMs: now,
        lastQuoteAtMs: now - (QUOTE_DEAD_SEC + 1) * 1000,
        metaFetchedAtSec: null,
      }).level,
    ).toBe('dead')
  })
})
