import { parseFinancialJuiceRss } from './financialJuice'
import {
  apiUrl,
  LIVE_DATA_RAW,
  liveNewsUrl,
  pagesNewsUrl,
  rss2jsonUrl,
} from './http'
import {
  fetchInvestingPrints,
  mergeInvestingActuals,
} from './investingCalendar'
import { sourceLabelJa, translateHeadline } from './jaHeadline'
import {
  displayCalendarTitle,
  englishTitleFromEventId,
  translateEventTitle,
} from './jaNews'
import { parseForexLiveRss, parseInvestingRss } from './wireFeeds'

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

/** Strict desk tiers — most FX blurbs stay white; red is rare. */
const HEADLINE_CRIT_RE =
  /為替介入|円買い介入|介入実施|介入観測が強|政策金利決定|Interest Rate Decision|Non-?Farm|NFP|雇用統計の結果|FOMC声明|FOMC決定|戦争|ミサイル|停戦決裂|制裁強化|暴落|急落|フラッシュクラッシュ|デフォルト/i
const HEADLINE_HI_RE =
  /パウエル.{0,8}(発言|講演|会見|証言)|植田.{0,8}(発言|講演|会見)|ラガルド.{0,8}(発言|講演|会見)|日銀(金融政策|決定会合)|ECB理事会|Core PCE|CPI(速報|結果)|PPI(速報|結果)|地政学リスク|停戦合意|制裁(発動|拡大)|介入警戒|円急(騰|落)|ドル急(騰|落)/i
const HEADLINE_MID_RE =
  /パウエル|植田総裁|ラガルド|FOMC|日銀|FRB議長|ECB|金利見通し|利上げ|利下げ|インフレ鈍化|インフレ加速|雇用統計|GDP速報|ISM|PMI|ドル円|円安進行|円高進行/i

/** X rail prefixes. Wires stay quiet unless the post is a release or FX shock. */
const X_VIP_RE = /^(トランプ|ベッセント)\s*·/
const X_WIRE_RE =
  /^(ロイター|ブルームバーグ|日経|FirstSquawk|DeItaone|LiveSquawk|FJ|FXStreet|InvestingLive|Timiraos|KathyLien|Chandler|PipCzar|JamesChen|FRB|ECB|日銀|BOJ|JFX小林|石川久美子|井口喜雄|YEN蔵|ForexLive|Investing)\s*·/
const X_MARKET_RE =
  /関税|ドル円|利下げ|利上げ|制裁|戦争|FRB|Fed\b|日銀|為替|tariff|yen\b|yield|sanction|ceasefire|recession/i
const X_STAT_RE =
  /ISM|CPI|PPI|PCE|GDP|失業|雇用統計|小売売上|天然ガス|Natural Gas|Jobless|Payroll|NFP|PMI|ACTUAL|実績|介入|原油|在庫|inventor/i

/** Strip desk wire labels before topic matching. */
export function stripHeadlineLabel(title: string): string {
  return title
    .normalize('NFKC')
    .replace(
      /^(Reuters|FJ|ForexLive|Investing|FirstSquawk|DeItaone|LiveSquawk|FXStreet|InvestingLive|Timiraos|KathyLien|Chandler|PipCzar|JamesChen|FRB|ECB|日銀|BOJ|JFX小林|石川久美子|井口喜雄|YEN蔵|トランプ|ベッセント|ロイター|ブルームバーグ|日経|フィナンシャルジュース|フォレックスライブ|インベスティング)\s*·\s*/i,
      '',
    )
    .trim()
}

/**
 * TTS / voice gate: FX + equity tape + AI/semiconductor impact stories.
 * Random corporate M&A and non-market politics stay silent.
 */
const FX_RELATED_RE =
  /ドル円|ユーロ円|ポンド円|豪ドル円|ドルスイス|対円|円相場|円安|円高|円買い|円売り|円介入|為替|ドル高|ドル安|ドル指数|通貨|外為|USD\/?JPY|EUR\/?USD|GBP\/?JPY|EUR\/?JPY|AUD\/?JPY|USD\/?CHF|GBP\/?USD|DXY|\bFX\b|forex|currency|\byen\b|\bdollar\b|euro\b|sterling|FRB|FOMC|\bFed\b|日銀|ECB|\bBOE\b|\bBoE\b|\bRBA\b|\bSNB\b|\bBOJ\b|\bBoJ\b|パウエル|植田|ラガルド|ベイリー|ベッセント|利上げ|利下げ|政策金利|金利決定|金利見通し|金利据え置き|イールド|米国債|国債利回り|\byields?\b|CPI|PPI|PCE|NFP|Non-?Farm|雇用統計|失業率|求人件数|GDP|ISM|PMI|小売売上|耐久財|消費者物価|生産者物価|関税|\btariffs?\b|制裁|地政学|リスクオフ|リスクオン|介入警戒|原油|WTI|金価格|ゴールド|\bgold\b/i

const EQUITY_RELATED_RE =
  /株価|株式|株が|株は|株式市場|株式相場|欧州株|米国株|日本株|中国株|ハイテク株|半導体株|銀行株|日経平均|日経225|TOPIX|ダウ|NYダウ|ナスダック|ナスダック総合|S&P\s*500|SPX|NDX|先物|IPO|上場廃止|時価総額|\bstocks?\b|\bequitys?\b|\bshares?\b|wall\s*street|sell[- ]?off|rally/i

const AI_RELATED_RE =
  /\bAI\b|ＡＩ|人工知能|生成AI|生成ＡＩ|ChatGPT|OpenAI|Anthropic|Gemini|DeepSeek|LLM|GPU|エヌビディア|NVIDIA|\bNVDA\b|Jensen\s+Huang|\bHuang\b|半導体|チップ|chipmaker|chip\b|TSMC|ブロードコム|Broadcom|AMD|Microsoft|マイクロソフト|Alphabet|Google|メタ\b|\bMeta\b|Apple|アップル|テスラ|\bTesla\b|OpenAI|機械学習|データセンター/i

/** @deprecated Prefer isMarketVoiceHeadline — kept for call sites/tests. */
export function isFxRelatedHeadline(title: string): boolean {
  return isMarketVoiceHeadline(title)
}

/** Speak FX, equity index/tape, and AI/semiconductor impact headlines. */
export function isMarketVoiceHeadline(title: string): boolean {
  const t = stripHeadlineLabel(title)
  return (
    FX_RELATED_RE.test(t) ||
    EQUITY_RELATED_RE.test(t) ||
    AI_RELATED_RE.test(t)
  )
}

function hasJapanese(text: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff]/.test(text)
}

/**
 * Keep Japanese wires and FX/macro English; drop FJ corporate/AI noise
 * that was flooding 最新ニュース.
 *
 * Note: all `FJ ·` rows score importance≥3 via X_WIRE_RE — do not use that
 * alone or corporate FJ blurbs refill the rail.
 */
export function isDeskRailHeadline(h: Headline): boolean {
  const title = h.title ?? ''
  if (hasJapanese(title)) return true
  if (h.source?.startsWith('X')) return true
  const t = stripHeadlineLabel(title)
  return FX_RELATED_RE.test(t) || EQUITY_RELATED_RE.test(t)
}

/** Prefer live-data Japanese titles; add FF-only rows; keep fresher figures. */
export function mergeCalendarRows(
  preferred: CalendarEvent[],
  extra: CalendarEvent[],
): CalendarEvent[] {
  const keyOf = (e: CalendarEvent): string => {
    const en = (englishTitleFromEventId(e.id) ?? e.title)
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
    return `${e.country}|${Math.round(e.time / 300)}|${en}`
  }
  const map = new Map<string, CalendarEvent>()
  for (const e of extra) map.set(keyOf(e), e)
  for (const e of preferred) {
    const k = keyOf(e)
    const prev = map.get(k)
    if (!prev) {
      map.set(k, e)
      continue
    }
    map.set(k, {
      ...e,
      actual: e.actual || prev.actual,
      forecast: e.forecast || prev.forecast,
      previous: e.previous || prev.previous,
      importance: Math.max(e.importance, prev.importance) as Importance,
    })
  }
  return [...map.values()].sort(
    (a, b) => a.time - b.time || b.importance - a.importance,
  )
}

/** Score a Reuters/Investing/X headline for desk color (1–5). Default = low. */
export function scoreHeadlineImportance(title: string): Importance {
  const raw = title.normalize('NFKC')
  const t = stripHeadlineLabel(title)
  if (X_VIP_RE.test(raw)) {
    if (
      HEADLINE_CRIT_RE.test(t) ||
      TIER5_RE.test(t) ||
      X_STAT_RE.test(t) ||
      X_MARKET_RE.test(t)
    ) {
      return 5
    }
    return 3
  }
  if (X_WIRE_RE.test(raw)) {
    if (HEADLINE_CRIT_RE.test(t) || TIER5_RE.test(t) || X_STAT_RE.test(t)) return 5
    if (X_MARKET_RE.test(t) || HEADLINE_HI_RE.test(t)) return 4
    return 3
  }
  if (HEADLINE_CRIT_RE.test(t) || TIER5_RE.test(t)) return 5
  if (HEADLINE_HI_RE.test(t)) return 4
  if (HEADLINE_MID_RE.test(t) || TIER4_RE.test(t)) return 3
  return 2
}

/** Desk-side summary from RSS blurb (no off-site navigation). */
export function summarizeHeadline(input: {
  title: string
  summary?: string
  source?: string
}): string {
  const title = translateHeadline(
    input.title
      .replace(/^Reuters ·\s*/i, '')
      .replace(/\s*[-–—]\s*Reuters\s*$/i, '')
      .trim(),
  )
  const raw = (input.summary ?? '').trim()
  if (raw) {
    let s = translateHeadline(
      raw
        .replace(/^Reuters\s*[-–—]\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    // Drop near-duplicate title-only blurbs.
    if (s.length >= 24 && s !== title && !title.startsWith(s.slice(0, 18))) {
      if (s.length > 220) s = `${s.slice(0, 217).replace(/\s+\S*$/, '')}…`
      return s
    }
  }
  const src = input.source ? `${sourceLabelJa(input.source)}配信。` : ''
  return `${translateHeadline(title)}。${src}詳細本文は未取得のため見出し要約のみ。`.trim()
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
    if (!['USD', 'JPY', 'EUR', 'GBP', 'AUD'].includes(country)) continue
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
    title: displayCalendarTitle(e),
  }))
}

export type CalendarSource =
  | 'live-data'
  | 'ff-live'
  | 'dev-ff'
  | 'investing'

export interface CalendarBundle {
  events: CalendarEvent[]
  fetchedAt: number | null
  source: CalendarSource
}

/** Overlay jp.investing.com 結果 onto FF/live rows (FF JSON dropped actuals). */
async function withInvestingActuals(
  bundle: CalendarBundle,
): Promise<CalendarBundle> {
  try {
    const prints = await fetchInvestingPrints()
    if (!prints.some((p) => p.actual)) return bundle
    const events = mergeInvestingActuals(bundle.events, prints)
    const filled = events.filter((e) => e.actual).length
    const before = bundle.events.filter((e) => e.actual).length
    if (filled <= before) return bundle
    return {
      events,
      fetchedAt: Math.floor(Date.now() / 1000),
      source:
        bundle.source === 'live-data' || bundle.source === 'ff-live'
          ? 'investing'
          : bundle.source,
    }
  } catch {
    return bundle
  }
}

async function loadLiveDataCalendar(): Promise<CalendarBundle | null> {
  try {
    const res = await fetch(liveNewsUrl('calendar'))
    if (!res.ok) return null
    const data = (await res.json()) as {
      events?: CalendarEvent[]
      fetchedAt?: number
    }
    if (!data.events?.length) return null
    return {
      events: localizeEvents(data.events),
      fetchedAt:
        typeof data.fetchedAt === 'number' ? data.fetchedAt : null,
      source: 'live-data',
    }
  } catch {
    return null
  }
}

async function loadFfLiveCalendar(): Promise<CalendarBundle | null> {
  const urls = import.meta.env.DEV
    ? [apiUrl('/api/ff/ff_calendar_thisweek.json')]
    : [
        'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
        apiUrl('/api/ff/ff_calendar_thisweek.json'),
      ]
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) continue
      const rows = (await res.json()) as FfRow[]
      const events = parseCalendarRows(rows)
      if (!events.length) continue
      return {
        events: localizeEvents(events),
        fetchedAt: Math.floor(Date.now() / 1000),
        source: import.meta.env.DEV ? 'dev-ff' : 'ff-live',
      }
    } catch {
      /* try next */
    }
  }
  return null
}

/**
 * Forex Factory schedule via CI live-data / FF live, then merge
 * jp.investing.com actuals (FF JSON no longer ships 結果).
 *
 * Never dump Japanese live-data titles for FF English just because the cron
 * is late (GitHub schedules often lag past 90 minutes).
 */
export async function fetchCalendarBundle(): Promise<CalendarBundle> {
  const [live, ff] = await Promise.all([
    loadLiveDataCalendar(),
    loadFfLiveCalendar(),
  ])
  if (live?.events.length && ff?.events.length) {
    return withInvestingActuals({
      events: mergeCalendarRows(live.events, ff.events),
      fetchedAt: Math.max(live.fetchedAt ?? 0, ff.fetchedAt ?? 0) || null,
      source: live.source,
    })
  }
  if (live?.events.length) return withInvestingActuals(live)
  if (ff?.events.length) return withInvestingActuals(ff)
  throw new Error('calendar empty')
}

/** Forex Factory calendar (desk currencies) via live-data / FF fallback. */
export async function fetchCalendarEvents(): Promise<CalendarEvent[]> {
  const b = await fetchCalendarBundle()
  return b.events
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
    let summary = rawDesc ? stripHtml(rawDesc) : undefined
    if (summary) {
      // Google News often prefixes with source crumbs / media captions.
      summary = summary
        .replace(/^.*?続きを読む\s*/u, '')
        .replace(/^.*?Read full article\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 480)
    }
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
      const key = h.title.replace(/^(Reuters|FJ|ForexLive|Investing) · /i, '').toLowerCase()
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
  return out.slice(0, 40)
}

type Rss2JsonItem = {
  title?: string
  link?: string
  pubDate?: string
  description?: string
}

/** Parse rss2json API payload into desk headlines. */
export function parseRss2JsonItems(
  data: { status?: string; items?: Rss2JsonItem[] },
  source: string,
  limit: number,
): Headline[] {
  if (data.status !== 'ok' || !Array.isArray(data.items)) return []
  const out: Headline[] = []
  for (const it of data.items.slice(0, limit)) {
    const rawTitle = (it.title ?? '').trim()
    const title = cleanHeadlineTitle(rawTitle, source)
    if (!title) continue
    const t = Date.parse(it.pubDate ?? '')
    const time = Number.isFinite(t) ? Math.floor(t / 1000) : Math.floor(Date.now() / 1000)
    let summary = it.description ? stripHtml(it.description) : undefined
    if (summary) {
      summary = summary.replace(/\s+/g, ' ').trim().slice(0, 480)
    }
    const display =
      source === 'Reuters'
        ? `Reuters · ${title}`
        : source === 'FJ'
          ? title.startsWith('FJ')
            ? title
            : `FJ · ${title}`
          : source === 'ForexLive'
            ? title.startsWith('ForexLive')
              ? title
              : `ForexLive · ${title}`
            : source === 'Investing'
              ? title.startsWith('Investing')
                ? title
                : `Investing · ${title}`
              : title
    out.push({
      id: `${source}-${time}-${title.slice(0, 40)}`,
      time,
      title: display,
      link: it.link || undefined,
      kind: 'headline',
      source,
      summary: summary && summary !== title ? summary : undefined,
      importance: scoreHeadlineImportance(display),
    })
  }
  return out
}

async function fetchRss2JsonFeed(
  feedUrl: string,
  source: string,
  limit: number,
): Promise<Headline[]> {
  const res = await fetch(rss2jsonUrl(feedUrl), {
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) return []
  const data = (await res.json()) as {
    status?: string
    items?: Rss2JsonItem[]
  }
  return parseRss2JsonItems(data, source, limit)
}

let liveWireCache: { at: number; items: Headline[] } | null = null
const LIVE_WIRE_TTL_MS = 45_000

/** Browser live wires when CI live-data cron stalls (GitHub delays * * * * *). */
async function fetchLiveWiresCached(): Promise<Headline[]> {
  if (
    liveWireCache &&
    Date.now() - liveWireCache.at < LIVE_WIRE_TTL_MS &&
    liveWireCache.items.length
  ) {
    return liveWireCache.items
  }
  const [fjRaw, forexLive, investingJp, investingEco] = await Promise.all([
    fetchRss2JsonFeed(
      'https://www.financialjuice.com/feed.ashx',
      'FJ',
      16,
    ).catch(() => [] as Headline[]),
    fetchRss2JsonFeed(
      'https://www.forexlive.com/feed/news',
      'ForexLive',
      14,
    ).catch(() => [] as Headline[]),
    fetchRss2JsonFeed(
      'https://jp.investing.com/rss/news_1.rss',
      'Investing',
      12,
    ).catch(() => [] as Headline[]),
    fetchRss2JsonFeed(
      'https://jp.investing.com/rss/news_95.rss',
      'Investing',
      10,
    ).catch(() => [] as Headline[]),
  ])
  // Japanese Investing first; keep only market-relevant English FJ/ForexLive.
  const fj = fjRaw.filter(isDeskRailHeadline)
  const fl = forexLive.filter(isDeskRailHeadline)
  const items = mergeHeadlines([
    investingEco,
    investingJp,
    fl,
    fj,
  ]).filter(isDeskRailHeadline)
  liveWireCache = { at: Date.now(), items }
  return items
}

async function loadHeadlineSnapshot(url: string): Promise<{
  headlines: Headline[]
  fetchedAt: number | null
}> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) })
  if (!res.ok) return { headlines: [], fetchedAt: null }
  const data = (await res.json()) as {
    headlines?: Headline[]
    fetchedAt?: number
  }
  const headlines = (data.headlines ?? []).map((h) => ({
    ...h,
    importance: h.importance ?? scoreHeadlineImportance(h.title),
  }))
  return {
    headlines,
    fetchedAt: typeof data.fetchedAt === 'number' ? data.fetchedAt : null,
  }
}

/** Fast wires first: FJ · ForexLive · Investing · Reuters / CI snapshot. */
export async function fetchHeadlines(): Promise<Headline[]> {
  if (!import.meta.env.DEV) {
    // CDN live-data + raw + Pages + live RSS (cron/CDN can each go stale alone).
    const bust = Date.now()
    const [cdnSnap, rawSnap, pagesSnap, wires] = await Promise.all([
      loadHeadlineSnapshot(liveNewsUrl('headlines')).catch(() => ({
        headlines: [] as Headline[],
        fetchedAt: null,
      })),
      loadHeadlineSnapshot(
        `${LIVE_DATA_RAW}/headlines.json?t=${bust}`,
      ).catch(() => ({
        headlines: [] as Headline[],
        fetchedAt: null,
      })),
      loadHeadlineSnapshot(pagesNewsUrl('headlines')).catch(() => ({
        headlines: [] as Headline[],
        fetchedAt: null,
      })),
      fetchLiveWiresCached().catch(() => [] as Headline[]),
    ])
    const snaps = [cdnSnap, rawSnap, pagesSnap].sort(
      (a, b) => (b.fetchedAt ?? 0) - (a.fetchedAt ?? 0),
    )
    const snap = (snaps.find((s) => s.headlines.length)?.headlines ?? []).filter(
      isDeskRailHeadline,
    )
    // Live JA wires first so English snapshot leftovers cannot bury them.
    const merged = mergeHeadlines([wires, snap]).filter(isDeskRailHeadline)
    if (!merged.length) throw new Error('headlines empty')
    return merged
  }
  const [
    reuters,
    vip,
    investingJp,
    investingFx,
    investingEco,
    fj,
    forexLive,
    forexLiveCb,
  ] = await Promise.all([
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
        return parseInvestingRss(await res.text(), 12)
      })
      .catch(() => [] as Headline[]),
    fetch(apiUrl('/api/investing-rss/rss/news_1.rss'))
      .then(async (res) => {
        if (!res.ok) return [] as Headline[]
        return parseInvestingRss(await res.text(), 10)
      })
      .catch(() => [] as Headline[]),
    fetch(apiUrl('/api/investing-jp/rss/news_95.rss'))
      .then(async (res) => {
        if (!res.ok) return [] as Headline[]
        return parseInvestingRss(await res.text(), 12)
      })
      .catch(() => [] as Headline[]),
    fetch(apiUrl('/api/financialjuice/feed.ashx'))
      .then(async (res) => {
        if (!res.ok) return [] as Headline[]
        return parseFinancialJuiceRss(await res.text(), 16)
      })
      .catch(() => [] as Headline[]),
    fetch(apiUrl('/api/forexlive/feed/news'))
      .then(async (res) => {
        if (!res.ok) return [] as Headline[]
        return parseForexLiveRss(await res.text(), 14)
      })
      .catch(() => [] as Headline[]),
    fetch(apiUrl('/api/forexlive/feed/centralbank'))
      .then(async (res) => {
        if (!res.ok) return [] as Headline[]
        return parseForexLiveRss(await res.text(), 10)
      })
      .catch(() => [] as Headline[]),
  ])
  const merged = mergeHeadlines([
    fj,
    forexLive,
    forexLiveCb,
    investingEco,
    investingFx,
    investingJp,
    vip,
    reuters,
  ])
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
