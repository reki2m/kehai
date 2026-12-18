import { describe, expect, it } from 'vitest'
import { parseRss2JsonItems } from './newsFeed'

describe('parseRss2JsonItems', () => {
  it('maps rss2json items into labeled headlines', () => {
    const rows = parseRss2JsonItems(
      {
        status: 'ok',
        items: [
          {
            title: 'UK PMI slows',
            link: 'https://example.com/a',
            pubDate: 'Wed, 16 Dec 2026 09:30:00 GMT',
            description: 'Flash reading missed forecasts.',
          },
        ],
      },
      'FJ',
      5,
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]!.title).toMatch(/^FJ ·/)
    expect(rows[0]!.time).toBe(Date.UTC(2026, 11, 16, 9, 30, 0) / 1000)
    expect(rows[0]!.summary).toContain('Flash')
  })

  it('returns empty on bad status', () => {
    expect(parseRss2JsonItems({ status: 'error', items: [] }, 'FJ', 5)).toEqual(
      [],
    )
  })
})
