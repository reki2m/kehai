import { apiUrl, liveNewsUrl } from './http'
import { translateEventTitle } from './jaNews'

export type NewsImpact = 'High' | 'Medium' | 'Low' | 'Holiday' | string

/** 1 = ほぼ無視 … 5 = 必須回避級 */
export type Importance = 1 | 2 | 3 | 4 | 5

export interface CalendarEvent {
  id: string
  time: number
  country: string
  title: string
  impact: NewsImpact
  importance: Importance
  forecast?: string
  previous?: string
  actual?: string
  kind: 'calendar' | 'speech' | 'headline'
}

export interface Headline {
  id: string
  time: number
  title: string
  link?: string
  kind: 'headline'
  /** Optional origin label, e.g. Reuters / Investing. */
  source?: string
  /** RSS summary when available (plain text). */
  summary?: string
  /** Desk color tier — scored from title keywords. */
  importance?: Importance
}

const SPEECH_RE =
  /speech|speak|speaks|remarks|testimony|press conference|FOMC|BoJ|BOJ|ECB|Fed |Powell|Ueda|Bailey|Lagarde|要人|講演|会見|声明/i

const TIER5_RE =
  /Non-Farm|NFP|Nonfarm|Interest Rate Decision|FOMC|Fed Rate|BoJ|BOJ Policy|Core PCE|CPI|GDP|Employment Change|Unemployment Rate|Powell|黒田|植田/i

const TIER4_RE =
  /Retail Sales|PPI|PMI|ISM|Durable Goods|Industrial Production|Consumer Confidence|JOLTS|Average Hourly|Building Permits|Housing Starts|Trade Balance|Flash GDP|Prelim GDP/i

interface FfRow {
  title?: string
  country?: string
  date?: string
  impact?: string
  forecast?: string
  previous?: string
  actual?: string
}

export function impactToImportance(
  impact: NewsImpact,
  title: string,
  kind: CalendarEvent['kind'],
): Importance {
  const speech = kind === 'speech' || SPEECH_RE.test(title)
  if (TIER5_RE.test(title) || (speech && /Powell|Ueda|FOMC|BoJ|BOJ|ECB|Fed Chair/i.test(title))) {
    return 5
  }
  if (impact === 'High' || (speech && impact === 'Medium')) {
    return TIER4_RE.test(title) || speech ? 5 : 4
  }
  if (impact === 'Medium' || TIER4_RE.test(title)) return 3
  if (impact === 'Low') return 2
  if (impact === 'Holiday') return 1
  return 2
}

const HEADLINE_HI_RE =
  /金利|利上げ|利下げ|介入|日銀|FRB|FOMC|ECB|CPI|雇用|NFP|戦争|停戦|制裁|原油急|暴落|急騰|パウエル|植田|ラガルド|Interest Rate|intervention|war|ceasefire|NFP|FOMC|BoJ|BOJ|Powell|Ueda|Lagarde/i
const HEADLINE_MID_RE =
  /ドル|円|為替|FX|国債|株|ナスダック|原油|金価格|ビットコイン|GDP|PMI|ISM|物価|インフレ|USD|JPY|EUR|GBP|yield|inflation|retail/i

/** Score a Reuters/Investing headline for desk color (1–5). */
export function scoreHeadlineImportance(title: string): Importance {
  const t = title.replace(/^Reuters ·\s*/i, '')
  if (TIER5_RE.test(t) || HEADLINE_HI_RE.test(t)) return 5
  if (TIER4_RE.test(t) || SPEECH_RE.test(t)) return 4
  if (HEADLINE_MID_RE.test(t)) return 3
  return 2
}

function stripHtml(s: string): string {
  return decode(
    s
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
}

function parseCalendarRows(rows: FfRow[]): CalendarEvent[] {
  const out: CalendarEvent[] = []
  for (const r of rows) {
    const country = (r.country ?? '').toUpperCase()
    if (!['USD', 'JPY', 'EUR', 'GBP'].includes(country)) continue
    const impact = (r.impact ?? 'Low') as NewsImpact
    if (impact === 'Holiday') continue
    const title = r.title ?? ''
    const t = Date.parse(r.date ?? '')
    if (!Number.isFinite(t)) continue
    const speech = SPEECH_RE.test(title)
    const kind = speech ? 'speech' : 'calendar'
    const importance = impactToImportance(impact, title, kind)
    if (importance < 2 && impact === 'Low' && !speech) continue
    out.push({
      id: `${Math.floor(t / 1000)}-${country}-${title}`,
      time: Math.floor(t / 1000),
      country,
      title: translateEventTitle(title),
      impact,
      importance,
      forecast: r.forecast || undefined,
      previous: r.previous || undefined,
      actual: r.actual || undefined,
      kind,
    })
  }
  out.sort((a, b) => a.time - b.time || b.importance - a.importance)
  return out
}

function localizeEvents(events: CalendarEvent[]): CalendarEvent[] {
  return events.map((e) => ({
    ...e,
    title: translateEventTitle(e.title),
  }))
}

/** Forex Factory calendar (USD/JPY focus) via faireconomy mirror / CI snapshot. */
export async function fetchCalendarEvents(): Promise<CalendarEvent[]> {
  if (!import.meta.env.DEV) {
    const res = await fetch(liveNewsUrl('calendar'))
    if (!res.ok) throw new Error(`calendar snapshot ${res.status}`)
    const data = (await res.json()) as { events?: CalendarEvent[] }
    if (!data.events?.length) throw new Error('calendar empty')
    return localizeEvents(data.events)
  }
  const res = await fetch(apiUrl('/api/ff/ff_calendar_thisweek.json'))
  if (!res.ok) throw new Error(`calendar ${res.status}`)
  const rows = (await res.json()) as FfRow[]
  return parseCalendarRows(rows)
}

/** Events due within leadSec that meet minImportance (default 3). */
export function eventsDueSoon(
  events: CalendarEvent[],
  nowSec = Date.now() / 1000,
  leadSec = 5 * 60,
  minImportance: Importance = 3,
): CalendarEvent[] {
  return events.filter(
    (e) =>
      e.importance >= minImportance &&
      e.time - nowSec <= leadSec &&
      e.time - nowSec > -30,
  )
}

/** Google News RSS of Reuters — Japanese locale for desk display. */
const REUTERS_GNEWS =
  'when:24h+site:reuters.com&hl=ja&gl=JP&ceid=JP:ja'
/** VIP / central-bank content (fills bare calendar “Speaks” rows). */
const VIP_GNEWS =
  '(%E3%83%A9%E3%82%AC%E3%83%AB%E3%83%89%20OR%20Lagarde%20OR%20%E6%A4%8D%E7%94%B0%20OR%20Ueda%20OR%20%E3%83%91%E3%82%A6%E3%82%A8%E3%83%AB%20OR%20Powell%20OR%20ECB%20OR%20%E6%97%A5%E9%8A%80)%20when:7d&hl=ja&gl=JP&ceid=JP:ja'

function cleanHeadlineTitle(title: string, source?: string): string {
  let t = title.trim()
  if (source === 'Reuters') {
    t = t.replace(/\s*[-–—]\s*Reuters\s*$/i, '').trim()
  }
  return t
}

function parseRssItems(
  xml: string,
  source: string,
  limit: number,
): Headline[] {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit)
  const out: Headline[] = []
  for (const m of items) {
    const block = m[1]!
    const rawTitle = decode(pick(block, 'title'))
    const title = cleanHeadlineTitle(rawTitle, source)
    const link = pick(block, 'link')
    const pub = pick(block, 'pubDate')
    const rawDesc =
      pick(block, 'description') ||
      pick(block, 'content:encoded') ||
      pick(block, 'summary')
    const summary = rawDesc ? stripHtml(rawDesc).slice(0, 480) : undefined
    const t = Date.parse(pub)
    if (!title) continue
    const time = Number.isFinite(t) ? Math.floor(t / 1000) : Date.now() / 1000
    const display = source === 'Reuters' ? `Reuters · ${title}` : title
    out.push({
      id: `${source}-${time}-${title.slice(0, 40)}`,
      time,
      title: display,
      link: link || undefined,
      kind: 'headline',
      source,
      summary: summary && summary !== title ? summary : undefined,
      importance: scoreHeadlineImportance(display),
    })
  }
  return out
}

function mergeHeadlines(groups: Headline[][]): Headline[] {
  const seen = new Set<string>()
  const out: Headline[] = []
  for (const group of groups) {
    for (const h of group) {
      const key = h.title.replace(/^Reuters · /, '').toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push({
        ...h,
        importance: h.importance ?? scoreHeadlineImportance(h.title),
      })
    }
  }
  out.sort(
    (a, b) =>
      b.time - a.time ||
      (b.importance ?? 0) - (a.importance ?? 0),
  )
  return out.slice(0, 28)
}

/** Reuters (via Google News) + Investing JP RSS / CI snapshot. */
export async function fetchHeadlines(): Promise<Headline[]> {
  if (!import.meta.env.DEV) {
    const res = await fetch(liveNewsUrl('headlines'))
    if (!res.ok) throw new Error(`headlines snapshot ${res.status}`)
    const data = (await res.json()) as { headlines?: Headline[] }
    return (data.headlines ?? []).map((h) => ({
      ...h,
      importance: h.importance ?? scoreHeadlineImportance(h.title),
    }))
  }
  const [reuters, vip, investing] = await Promise.all([
    fetch(apiUrl(`/api/gnews/rss/search?q=${REUTERS_GNEWS}`))
      .then(async (res) => {
        if (!res.ok) return [] as Headline[]
        return parseRssItems(await res.text(), 'Reuters', 14)
      })
      .catch(() => [] as Headline[]),
    fetch(apiUrl(`/api/gnews/rss/search?q=${VIP_GNEWS}`))
      .then(async (res) => {
        if (!res.ok) return [] as Headline[]
        return parseRssItems(await res.text(), 'Reuters', 10)
      })
      .catch(() => [] as Headline[]),
    fetch(apiUrl('/api/investing-jp/rss/news_1.rss'))
      .then(async (res) => {
        if (!res.ok) return [] as Headline[]
        return parseRssItems(await res.text(), 'Investing', 12)
      })
      .catch(() => [] as Headline[]),
  ])
  const merged = mergeHeadlines([vip, reuters, investing])
  if (!merged.length) throw new Error('rss empty')
  return merged
}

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
}
