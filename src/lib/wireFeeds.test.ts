import { describe, expect, it } from 'vitest'
import { parseForexLiveRss, parseInvestingRss } from './wireFeeds'
import { scoreHeadlineImportance } from './newsFeed'

const FL = `<?xml version="1.0"?><rss><channel>
<item>
  <title>German factory output drops 2.8% in October</title>
  <link>https://www.forexlive.com/a</link>
  <pubDate>Tue, 08 Dec 2026 07:00:00 GMT</pubDate>
  <guid>fl-1</guid>
</item>
</channel></rss>`

const INV = `<?xml version="1.0"?><rss><channel>
<item>
  <title>US CPI Actual 2.7% (Forecast 2.6%, Previous 2.8%)</title>
  <link>https://www.investing.com/a</link>
  <pubDate>Tue, 08 Dec 2026 08:30:00 GMT</pubDate>
  <guid>inv-1</guid>
</item>
</channel></rss>`

describe('wireFeeds', () => {
  it('labels ForexLive rows for the desk', () => {
    const rows = parseForexLiveRss(FL)
    expect(rows[0]?.source).toBe('ForexLive')
    expect(rows[0]?.title.startsWith('ForexLive · ')).toBe(true)
  })

  it('scores Investing indicator prints high', () => {
    const rows = parseInvestingRss(INV)
    expect(rows[0]?.source).toBe('Investing')
    expect(scoreHeadlineImportance(rows[0]!.title)).toBeGreaterThanOrEqual(4)
  })
})
