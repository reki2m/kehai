import { describe, expect, it } from 'vitest'
import {
  bandImportance,
  dedupeLearnedHeadlines,
  isBandWorthy,
  learnFromHeadlines,
} from './newsLearn'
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

  it('keeps the earliest wire and drops a later duplicate story', () => {
    const early: Headline = {
      id: 'fl-1',
      time: 1_700_000_000,
      title: 'ForexLive · US CPI rises 0.3% in January',
      kind: 'headline',
      source: 'ForexLive',
      importance: 5,
    }
    const late: Headline = {
      id: 'inv-1',
      time: 1_700_000_120,
      title: 'Investing · US CPI rises 0.3% in January',
      kind: 'headline',
      source: 'Investing',
      importance: 5,
    }
    const out = dedupeLearnedHeadlines([late, early])
    expect(out).toHaveLength(1)
    expect(out[0]?.source).toBe('ForexLive')
  })

  it('prefers the faster source when arrivals are nearly tied', () => {
    const fj: Headline = {
      id: 'fj-1',
      time: 1_700_000_010,
      title: 'FJ · ECB holds rates steady',
      kind: 'headline',
      source: 'FJ',
      importance: 4,
    }
    const inv: Headline = {
      id: 'inv-2',
      time: 1_700_000_000,
      title: 'Investing · ECB holds rates steady',
      kind: 'headline',
      source: 'Investing',
      importance: 4,
    }
    const out = dedupeLearnedHeadlines([inv, fj])
    expect(out).toHaveLength(1)
    expect(out[0]?.source).toBe('FJ')
  })
})
