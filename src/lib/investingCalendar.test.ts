import { describe, expect, it } from 'vitest'
import type { CalendarEvent } from './newsFeed'
import {
  etWallToUnix,
  mergeInvestingActuals,
  parseInvestingCalendarMarkdown,
  topicKey,
} from './investingCalendar'

const SAMPLE = `
経済指標カレンダー

2026年12月15日火曜日

| 時間 | 通貨 | 指標 | 重要性 | 結果 | 予想 | 前回 |  |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 08:30 US | 08:30 | US | [生産者物価指数 (前月比) (11月)](https://jp.investing.com/economic-calendar/ppi-238) 結果:-0.1% 予想:-0.1% 前日終値: 0.1% |  | -0.1% | -0.1% | 0.1% |  |
| 08:30 US | 08:30 | US | [コアPPI (前月比) (11月)](https://jp.investing.com/economic-calendar/core-ppi-62) 結果:0.4% 予想:0.2% 前日終値: 0.0% |  | 0.4% | 0.2% | 0.0% |  |
| 05:00 EU | 05:00 | EU | [ZEW景況感指数 (12月)](https://jp.investing.com/economic-calendar/zew-economic-sentiment-310) 結果:21.6 予想:23.3 前日終値:26.5 |  | 21.6 | 23.3 | 26.5 |  |
| 02:00 UK | 02:00 | UK | [失業率 (10月)](https://jp.investing.com/economic-calendar/unemployment-rate-297) 結果:4.7% 予想:4.6% 前日終値:4.6% |  | 4.7% | 4.6% | 4.6% |  |
`

describe('parseInvestingCalendarMarkdown', () => {
  it('reads JP Investing 結果 / 予想 / 前回', () => {
    const rows = parseInvestingCalendarMarkdown(SAMPLE)
    expect(rows.length).toBe(4)
    const ppi = rows.find((r) => r.title.includes('生産者物価指数'))
    expect(ppi).toMatchObject({
      country: 'USD',
      hm: '08:30',
      actual: '-0.1%',
      forecast: '-0.1%',
      previous: '0.1%',
    })
    expect(ppi?.time).toBe(etWallToUnix(2026, 12, 15, '08:30'))
    expect(topicKey('Core PPI m/m')).toBe('coreppi')
  })
})

describe('mergeInvestingActuals', () => {
  it('fills empty desk actuals from Investing prints', () => {
    const prints = parseInvestingCalendarMarkdown(SAMPLE)
    const t = etWallToUnix(2026, 12, 15, '08:30') ?? 1_797_341_400
    const events: CalendarEvent[] = [
      {
        id: `${t}-USD-PPI m/m`,
        time: t,
        country: 'USD',
        title: '生産者物価指数(PPI) 前月比',
        impact: 'High',
        importance: 5,
        forecast: '-0.1%',
        previous: '0.3%',
        kind: 'calendar',
      },
      {
        id: `${t}-USD-Core PPI m/m`,
        time: t,
        country: 'USD',
        title: 'コアPPI 前月比',
        impact: 'High',
        importance: 5,
        forecast: '0.2%',
        previous: '0.3%',
        kind: 'calendar',
      },
      {
        id: `${t}-EUR-ZEW Economic Sentiment`,
        time: etWallToUnix(2026, 12, 15, '05:00') ?? t,
        country: 'EUR',
        title: 'ZEW Economic Sentiment',
        impact: 'Low',
        importance: 2,
        kind: 'calendar',
      },
      {
        id: `${t}-EUR-Final CPI y/y`,
        time: t,
        country: 'EUR',
        title: '確報 消費者物価指数(CPI) 前年比',
        impact: 'Low',
        importance: 5,
        kind: 'calendar',
      },
    ]
    const next = mergeInvestingActuals(events, prints)
    expect(next[0]?.actual).toBe('-0.1%')
    expect(next[1]?.actual).toBe('0.4%')
    // EU-flagged ZEW row (not the German 24.0 print).
    expect(next[2]?.actual).toBe('21.6')
    // No yy print in sample for Final CPI — must stay empty (not steal m/m).
    expect(next[3]?.actual).toBeUndefined()
  })
})
