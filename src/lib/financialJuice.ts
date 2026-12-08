/**
 * FinancialJuice public RSS → desk headlines.
 * X/@financialjuice via FxEmbed is unreliable (404/500); this feed is the live path.
 */
import { scoreHeadlineImportance, type Headline } from './newsFeed'

export const FJ_LABEL = 'FJ'
export const FJ_SOURCE = 'FJ'
export const FJ_FEED_URL = 'https://www.financialjuice.com/feed.ashx'

function pick(block: string, tag: string): string {
  const m = block.match(
    new RegExp(
      `<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>|<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`,
    ),
  )
  return (m?.[1] ?? m?.[2] ?? '').trim()
}

function decode(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
}

/** Strip the feed's "FinancialJuice:" prefix; desk uses FJ · … */
export function cleanFjTitle(raw: string): string {
  return decode(raw)
    .replace(/^FinancialJuice\s*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseFinancialJuiceRss(xml: string, limit = 16): Headline[] {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit)
  const out: Headline[] = []
  for (const m of items) {
    const block = m[1]!
    const body = cleanFjTitle(pick(block, 'title'))
    if (!body) continue
    const link = pick(block, 'link')
    const pub = pick(block, 'pubDate')
    const guid = pick(block, 'guid')
    const t = Date.parse(pub)
    const time = Number.isFinite(t) ? Math.floor(t / 1000) : Math.floor(Date.now() / 1000)
    const title = `${FJ_LABEL} · ${body.slice(0, 180)}`
    out.push({
      id: guid ? `fj-${guid}` : `fj-${time}-${body.slice(0, 40)}`,
      time,
      title,
      link: link || undefined,
      kind: 'headline',
      source: FJ_SOURCE,
      summary: body,
      importance: scoreHeadlineImportance(title),
    })
  }
  return out
}
