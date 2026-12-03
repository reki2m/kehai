import { describe, expect, it } from 'vitest'
import { bandImportance, isBandWorthy, learnFromHeadlines } from './newsLearn'
import type { Headline } from './newsFeed'

describe('newsLearn', () => {
  it('keeps a release on the band and leaves chatter off', () => {
    expect(isBandWorthy('FirstSquawk · OIL INVENTORIES DRAW')).toBe(true)
    expect(isBandWorthy('トランプ · Tariffs start Friday.')).toBe(true)
    expect(isBandWorthy('FirstSquawk · HUANG COMMENT about a private meeting')).toBe(
      false,
    )
  })

  it('raises a repeated shock topic onto the band', () => {
    const title = 'ロイター · 南アフリカの港湾ストが長期化'
    expect(bandImportance(title)).toBeLessThan(4)
    const row = (id: string): Headline => ({
      id,
      time: 1_700_000_000,
      title,
      kind: 'headline',
      importance: 4,
    })
    const now = 1_700_000_100
    learnFromHeadlines([row('a')], now)
    learnFromHeadlines([row('b')], now)
    learnFromHeadlines([row('c')], now)
    expect(isBandWorthy(title)).toBe(true)
  })
})
