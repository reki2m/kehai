import { describe, expect, it } from 'vitest'
import {
  isDeskRailHeadline,
  mergeCalendarRows,
  type CalendarEvent,
  type Headline,
} from './newsFeed'

function h(partial: Partial<Headline> & Pick<Headline, 'title'>): Headline {
  return {
    id: partial.id ?? partial.title,
    time: partial.time ?? 1_800_000_000,
    kind: 'headline',
    source: partial.source ?? 'FJ',
    importance: partial.importance,
    title: partial.title,
  }
}

describe('isDeskRailHeadline', () => {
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

describe('mergeCalendarRows', () => {
  it('keeps Japanese live titles when FF English duplicates arrive', () => {
    const live: CalendarEvent = {
      id: '100-USD-NAHB Housing Market Index',
      time: 100,
      country: 'USD',
      title: 'NAHB住宅市場指数',
      impact: 'Medium',
      importance: 3,
      kind: 'calendar',
    }
    const ff: CalendarEvent = {
      id: '100-USD-NAHB Housing Market Index',
      time: 100,
      country: 'USD',
      title: 'NAHB Housing Market Index',
      impact: 'Medium',
      importance: 3,
      kind: 'calendar',
      actual: '37',
    }
    const merged = mergeCalendarRows([live], [ff])
    expect(merged).toHaveLength(1)
    expect(merged[0]!.title).toBe('NAHB住宅市場指数')
    expect(merged[0]!.actual).toBe('37')
  })
})
