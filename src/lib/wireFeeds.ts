/**
 * Fast wire RSS: ForexLive + Investing.com (forex + economic indicators).
 * Titles are prefixed so scoring / band filters see them as wires.
 */
import { scoreHeadlineImportance, type Headline } from './newsFeed'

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

function stripHtml(s: string): string {
  return decode(s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
}

export function parseWireRss(
  xml: string,
  opts: { source: string; label: string; limit?: number; idPrefix?: string },
): Headline[] {
  const limit = opts.limit ?? 12
  const prefix = opts.idPrefix ?? opts.source.toLowerCase()
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit)
  const out: Headline[] = []
  for (const m of items) {
    const block = m[1]!
    const raw = stripHtml(pick(block, 'title'))
      .replace(new RegExp(`^${opts.label}\\s*[:\\-–—]\\s*`, 'i'), '')
      .replace(/^ForexLive\s*[:\-–—]\s*/i, '')
      .replace(/^Investing\.?com\s*[:\-–—]\s*/i, '')
      .trim()
    if (!raw) continue
    const link = pick(block, 'link')
    const pub = pick(block, 'pubDate')
    const guid = pick(block, 'guid')
    const desc = stripHtml(pick(block, 'description') || pick(block, 'content:encoded'))
    const t = Date.parse(pub)
    const time = Number.isFinite(t) ? Math.floor(t / 1000) : Math.floor(Date.now() / 1000)
    const title = `${opts.label} · ${raw.slice(0, 180)}`
    out.push({
      id: guid ? `${prefix}-${guid}` : `${prefix}-${time}-${raw.slice(0, 40)}`,
      time,
      title,
      link: link || undefined,
      kind: 'headline',
      source: opts.source,
      summary: desc && desc !== raw ? desc.slice(0, 480) : raw,
      importance: scoreHeadlineImportance(title),
    })
  }
  return out
}

export function parseForexLiveRss(xml: string, limit = 14): Headline[] {
  return parseWireRss(xml, {
    source: 'ForexLive',
    label: 'ForexLive',
    limit,
    idPrefix: 'fl',
  })
}

export function parseInvestingRss(xml: string, limit = 12): Headline[] {
  return parseWireRss(xml, {
    source: 'Investing',
    label: 'Investing',
    limit,
    idPrefix: 'inv',
  })
}
