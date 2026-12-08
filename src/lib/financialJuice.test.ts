import { describe, expect, it } from 'vitest'
import { cleanFjTitle, parseFinancialJuiceRss } from './financialJuice'
import { scoreHeadlineImportance } from './newsFeed'

const SAMPLE = `<?xml version="1.0"?>
<rss version="2.0"><channel>
<item>
  <title>FinancialJuice: French Current Account Actual -3.4B (Forecast -, Previous -2.7B)</title>
  <link>https://www.financialjuice.com/News/1.aspx</link>
  <pubDate>Tue, 08 Dec 2026 07:45:46 GMT</pubDate>
  <guid isPermaLink="false">9884483</guid>
</item>
<item>
  <title>FinancialJuice: EU's Ribera: More antitrust, tech investigations on the way.</title>
  <link>https://www.financialjuice.com/News/2.aspx</link>
  <pubDate>Tue, 08 Dec 2026 08:26:02 GMT</pubDate>
  <guid isPermaLink="false">9884528</guid>
</item>
</channel></rss>`

describe('financialJuice RSS', () => {
  it('strips the FinancialJuice: prefix', () => {
    expect(cleanFjTitle('FinancialJuice: Oil inventories draw')).toBe(
      'Oil inventories draw',
    )
  })

  it('parses release rows onto the desk as FJ ·', () => {
    const rows = parseFinancialJuiceRss(SAMPLE, 8)
    expect(rows).toHaveLength(2)
    expect(rows[0]?.source).toBe('FJ')
    expect(rows[0]?.title.startsWith('FJ · ')).toBe(true)
    expect(rows[0]?.id).toBe('fj-9884483')
    expect(scoreHeadlineImportance(rows[0]!.title)).toBeGreaterThanOrEqual(4)
  })
})
