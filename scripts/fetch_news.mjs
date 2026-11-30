#!/usr/bin/env node
/** Fetch FF calendar + Reuters(Google News) + Investing JP RSS into public/live. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { translateEventTitle } from './jaNews.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'live')
mkdirSync(OUT, { recursive: true })

const SPEECH_RE =
  /speech|speak|speaks|remarks|testimony|press conference|FOMC|BoJ|BOJ|ECB|Fed |Powell|Ueda|Bailey|Lagarde|要人|講演|会見|声明/i
const TIER5_RE =
  /Non-Farm|NFP|Nonfarm|Interest Rate Decision|FOMC|Fed Rate|BoJ|BOJ Policy|Core PCE|CPI|GDP|Employment Change|Unemployment Rate|Powell|黒田|植田/i
const TIER4_RE =
  /Retail Sales|PPI|PMI|ISM|Durable Goods|Industrial Production|Consumer Confidence|JOLTS|Average Hourly|Building Permits|Housing Starts|Trade Balance|Flash GDP|Prelim GDP/i

const REUTERS_GNEWS_URL =
  'https://news.google.com/rss/search?q=when:24h+site:reuters.com&hl=ja&gl=JP&ceid=JP:ja'
const VIP_GNEWS_URL =
  'https://news.google.com/rss/search?q=(%E3%83%A9%E3%82%AC%E3%83%AB%E3%83%89%20OR%20Lagarde%20OR%20%E6%A4%8D%E7%94%B0%20OR%20Ueda%20OR%20%E3%83%91%E3%82%A6%E3%82%A8%E3%83%AB%20OR%20Powell%20OR%20ECB%20OR%20%E6%97%A5%E9%8A%80)%20when:7d&hl=ja&gl=JP&ceid=JP:ja'

function impactToImportance(impact, title, kind) {
  const speech = kind === 'speech' || SPEECH_RE.test(title)
  if (
    TIER5_RE.test(title) ||
    (speech && /Powell|Ueda|FOMC|BoJ|BOJ|ECB|Fed Chair/i.test(title))
  ) {
    return 5
  }
  if (impact === 'High' || (speech && impact === 'Medium')) {
    return TIER4_RE.test(title) || speech ? 5 : 4
  }
  if (impact === 'Medium' || TIER4_RE.test(title)) return 3
  if (impact === 'Low') return 2
  return 2
}

function pick(block, tag) {
  const m = block.match(
    new RegExp(
      `<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>|<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`,
    ),
  )
  return (m?.[1] ?? m?.[2] ?? '').trim()
}

function decode(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

function cleanTitle(title, source) {
  let t = title.trim()
  if (source === 'Reuters') {
    t = t.replace(/\s*[-–—]\s*Reuters\s*$/i, '').trim()
  }
  return t
}

function parseRss(xml, source, limit) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit)
  const out = []
  for (const m of items) {
    const block = m[1]
    const raw = decode(pick(block, 'title'))
    const title = cleanTitle(raw, source)
    const link = pick(block, 'link')
    const pub = pick(block, 'pubDate')
    const t = Date.parse(pub)
    if (!title) continue
    const time = Number.isFinite(t) ? Math.floor(t / 1000) : fetchedAt
    out.push({
      id: `${source}-${time}-${title.slice(0, 40)}`,
      time,
      title: source === 'Reuters' ? `Reuters · ${title}` : title,
      link: link || undefined,
      kind: 'headline',
      source,
    })
  }
  return out
}

function mergeHeadlines(groups) {
  const seen = new Set()
  const out = []
  for (const group of groups) {
    for (const h of group) {
      const key = h.title.replace(/^Reuters · /, '').toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(h)
    }
  }
  out.sort((a, b) => b.time - a.time)
  return out.slice(0, 28)
}

const fetchedAt = Math.floor(Date.now() / 1000)

const calRes = await fetch(
  'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
  { headers: { 'User-Agent': 'Mozilla/5.0 KEHAI-news' } },
)
if (!calRes.ok) throw new Error(`calendar ${calRes.status}`)
const rows = await calRes.json()
const events = []
for (const r of rows) {
  const country = (r.country ?? '').toUpperCase()
  if (!['USD', 'JPY', 'EUR', 'GBP'].includes(country)) continue
  const impact = r.impact ?? 'Low'
  if (impact === 'Holiday') continue
  const titleEn = r.title ?? ''
  const t = Date.parse(r.date ?? '')
  if (!Number.isFinite(t)) continue
  const speech = SPEECH_RE.test(titleEn)
  const kind = speech ? 'speech' : 'calendar'
  const importance = impactToImportance(impact, titleEn, kind)
  if (importance < 2 && impact === 'Low' && !speech) continue
  const title = translateEventTitle(titleEn)
  events.push({
    id: `${Math.floor(t / 1000)}-${country}-${titleEn}`,
    time: Math.floor(t / 1000),
    country,
    title,
    impact,
    importance,
    forecast: r.forecast || undefined,
    previous: r.previous || undefined,
    actual: r.actual || undefined,
    kind,
  })
}
events.sort((a, b) => a.time - b.time || b.importance - a.importance)

let reuters = []
try {
  const rssRes = await fetch(REUTERS_GNEWS_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 KEHAI-news' },
  })
  if (rssRes.ok) {
    reuters = parseRss(await rssRes.text(), 'Reuters', 14)
  } else {
    console.error('reuters gnews status', rssRes.status)
  }
} catch (e) {
  console.error('reuters gnews fail', e.message || e)
}

let vip = []
try {
  const rssRes = await fetch(VIP_GNEWS_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0 KEHAI-news' },
  })
  if (rssRes.ok) {
    vip = parseRss(await rssRes.text(), 'Reuters', 10)
  } else {
    console.error('vip gnews status', rssRes.status)
  }
} catch (e) {
  console.error('vip gnews fail', e.message || e)
}

let investing = []
try {
  const rssRes = await fetch('https://jp.investing.com/rss/news_1.rss', {
    headers: { 'User-Agent': 'Mozilla/5.0 KEHAI-news' },
  })
  if (rssRes.ok) {
    investing = parseRss(await rssRes.text(), 'Investing', 12)
  }
} catch (e) {
  console.error('investing fail', e.message || e)
}

const headlines = mergeHeadlines([vip, reuters, investing])

writeFileSync(
  join(OUT, 'calendar.json'),
  JSON.stringify({ fetchedAt, events }),
)
writeFileSync(
  join(OUT, 'headlines.json'),
  JSON.stringify({ fetchedAt, headlines }),
)
console.log('news ok', {
  events: events.length,
  headlines: headlines.length,
  reuters: reuters.length,
  vip: vip.length,
  investing: investing.length,
  fetchedAt,
})
