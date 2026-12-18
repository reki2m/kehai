import { describe, expect, it } from 'vitest'
import {
  isDeskRailHeadline,
  parseRss2JsonItems,
  parseRssPubDateMs,
  type Headline,
} from './newsFeed'

describe('parseRssPubDateMs', () => {
  it('treats naive rss2json timestamps as UTC (not local)', () => {
    // FinancialJuice via rss2json — wall clock is UTC without a zone suffix.
    const ms = parseRssPubDateMs('2026-12-18 03:39:25')
    expect(ms).toBe(Date.UTC(2026, 11, 18, 3, 39, 25))
    const jst = new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms))
    expect(jst).toBe('12:39')
  })

  it('keeps explicit GMT / offset stamps', () => {
    expect(parseRssPubDateMs('Wed, 16 Dec 2026 09:30:00 GMT')).toBe(
      Date.UTC(2026, 11, 16, 9, 30, 0),
    )
    expect(parseRssPubDateMs('2026-12-18T03:39:25Z')).toBe(
      Date.UTC(2026, 11, 18, 3, 39, 25),
    )
  })
})

describe('parseRss2JsonItems pubDate', () => {
  it('labels FJ tip at JST noon when rss2json says 03:39', () => {
    const rows = parseRss2JsonItems(
      {
        status: 'ok',
        items: [
          {
            title: 'China finance ministry offers bonds',
            pubDate: '2026-12-18 03:39:25',
          },
        ],
      },
      'FJ',
      5,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]!.time).toBe(Math.floor(Date.UTC(2026, 11, 18, 3, 39, 25) / 1000))
  })
})

describe('isDeskRailHeadline', () => {
  function h(partial: Partial<Headline> & Pick<Headline, 'title'>): Headline {
    return {
      id: partial.id ?? partial.title,
      time: partial.time ?? 1_800_000_000,
      kind: 'headline',
      source: partial.source ?? 'FJ',
      title: partial.title,
    }
  }

  it('keeps Japanese Investing wires', () => {
    expect(
      isDeskRailHeadline(
        h({
          source: 'Investing',
          title: 'Investing · ドル円は162円台でもみ合い',
        }),
      ),
    ).toBe(true)
  })

  it('drops English FJ corporate noise', () => {
    expect(
      isDeskRailHeadline(
        h({
          source: 'FJ',
          title:
            'FJ · Microsoft pleased to join White House accord on super intelligence',
        }),
      ),
    ).toBe(false)
  })

  it('keeps English FX / CPI prints', () => {
    expect(
      isDeskRailHeadline(
        h({
          source: 'FJ',
          title: 'FJ · US CPI YoY ACTUAL 3.1% VS 2.9% EXPECTED',
        }),
      ),
    ).toBe(true)
  })
})
