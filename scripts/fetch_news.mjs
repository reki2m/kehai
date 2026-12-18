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

/** rss2json / naive ISO times are UTC; do not let host TZ shift them. */
function parseRssPubDateMs(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return NaN
  if (/Z$/i.test(s) || /\bGMT\b/i.test(s) || /[+-]\d{2}:?\d{2}\s*$/.test(s)) {
    return Date.parse(s)
  }
  const m = s.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/,
  )
  if (m) {
    return Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6] ?? 0),
    )
  }
  return Date.parse(s)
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
    const t = parseRssPubDateMs(pub)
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

/** Overlay jp.investing.com 結果 — FF JSON no longer includes actual. */
async function mergeInvestingActualsInto(events) {
  try {
    const res = await fetch(
      'https://r.jina.ai/https://jp.investing.com/economic-calendar/',
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 KEHAI-news',
          Accept: 'text/plain',
        },
        signal: AbortSignal.timeout(45_000),
      },
    )
    if (!res.ok) throw new Error(`status ${res.status}`)
    const md = await res.text()
    const dateM = md.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
    const rowRe =
      /\|\s*\d{1,2}:\d{2}\s+[A-Z]{2}\s*\|\s*(\d{1,2}:\d{2})\s*\|\s*([A-Z]{2})\s*\|\s*\[([^\]]+)\]\([^)]+\)\s*(?:結果:\s*([^\s|]*))?\s*(?:予想:\s*([^\s|]*))?\s*(?:前日終値:\s*([^\s|]*))?/g
    const ccyMap = {
      US: 'USD',
      JP: 'JPY',
      EU: 'EUR',
      DE: 'EUR',
      FR: 'EUR',
      IT: 'EUR',
      ES: 'EUR',
      UK: 'GBP',
      GB: 'GBP',
      AU: 'AUD',
    }
    const empty = new Set(['', '-', '—', '－'])
    const fig = (v) => {
      const s = (v ?? '').replace(/\s+/g, '').trim()
      return !s || empty.has(s) ? undefined : s
    }
    const prints = []
    for (const m of md.matchAll(rowRe)) {
      const country = ccyMap[m[2]]
      if (!country) continue
      prints.push({
        country,
        region: m[2],
        title: m[3].trim(),
        actual: fig(m[4]),
        forecast: fig(m[5]),
        previous: fig(m[6]),
      })
    }
    const norm = (t) =>
      t
        .normalize('NFKC')
        .replace(/[（(][^）)]*[）)]/g, '')
        .replace(/[・·\s_\-–—]/g, '')
        .toLowerCase()
    const topic = (t) => {
      const s = t.normalize('NFKC')
      if (/core\s*ppi|コアppi|コア生産者物価/i.test(s)) return 'coreppi'
      if (/\bppi\b|生産者物価|卸売物価/i.test(s)) return 'ppi'
      if (/core\s*cpi|コアcpi/i.test(s)) return 'corecpi'
      if (/\bcpi\b|消費者物価|hicp/i.test(s)) return 'cpi'
      if (/unemployment|失業率/i.test(s)) return 'unemp'
      if (/claimant|失業保険/i.test(s)) return 'claims'
      if (/zew.*current|現在の.*zew|zewの状況/i.test(s)) return 'zewcur'
      if (/zew/i.test(s)) return 'zew'
      if (/empire|ニューヨーク連銀/i.test(s)) return 'empire'
      if (/adp/i.test(s)) return 'adp'
      if (/retail|小売/i.test(s)) return 'retail'
      return null
    }
    const period = (t) => {
      const s = t.normalize('NFKC')
      if (/前年|y\/y|yoy/i.test(s)) return 'yy'
      if (/前月|m\/m|mom/i.test(s)) return 'mm'
      return null
    }
    const score = (a, b) => {
      const na = norm(a)
      const nb = norm(b)
      if (!na || !nb) return 0
      const pa = period(a)
      const pb = period(b)
      if (pa && pb && pa !== pb) return 0
      if (na === nb) return 1
      if (na.includes(nb) || nb.includes(na)) return 0.85
      const ta = topic(a)
      const tb = topic(b)
      if (ta && tb && ta === tb) return 0.72
      return 0
    }
    const used = new Set()
    let filled = 0
    for (const e of events) {
      if (e.kind !== 'calendar' || e.actual) continue
      let best = -1
      let bestScore = 0
      const en = e.id.replace(/^\d+-[A-Z]{3}-/, '')
      const wantsGerman = /ドイツ|german/i.test(`${e.title} ${en}`)
      for (let i = 0; i < prints.length; i++) {
        if (used.has(i)) continue
        const p = prints[i]
        if (p.country !== e.country || !p.actual) continue
        if (p.country === 'EUR') {
          const blob = `${e.title} ${en} ${p.title}`
          if (/zew|ifo|wpi|卸売/i.test(blob)) {
            const printDe = p.region === 'DE' || /ドイツ|german/i.test(p.title)
            if (wantsGerman !== printDe) continue
          }
          const wantsEs = /スペイン|spanish/i.test(`${e.title} ${en}`)
          const printEs = p.region === 'ES' || /スペイン|spanish/i.test(p.title)
          if (/cpi|hicp|消費者物価/i.test(blob) && wantsEs !== printEs) continue
          const wantsFr = /フランス|french/i.test(`${e.title} ${en}`)
          const printFr = p.region === 'FR' || /フランス|french/i.test(p.title)
          if (/pmi|cpi|消費者/i.test(blob) && wantsFr !== printFr) continue
        }
        const s = Math.max(score(e.title, p.title), score(en, p.title))
        if (s > bestScore) {
          bestScore = s
          best = i
        }
      }
      if (best < 0 || bestScore < 0.6) continue
      used.add(best)
      const p = prints[best]
      e.actual = p.actual
      if (!e.forecast && p.forecast) e.forecast = p.forecast
      if (!e.previous && p.previous) e.previous = p.previous
      filled += 1
    }
    console.log(
      'investing actuals',
      prints.filter((p) => p.actual).length,
      'merged',
      filled,
      dateM ? dateM[0] : '',
    )
  } catch (e) {
    console.error('investing calendar fail', e.message || e)
  }
}

await mergeInvestingActualsInto(events)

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

function parseLabeledRss(xml, source, label, idPrefix, limit, stripRe) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit)
  const out = []
  for (const m of items) {
    const block = m[1]
    let raw = decode(pick(block, 'title')).replace(/\s+/g, ' ').trim()
    if (stripRe) raw = raw.replace(stripRe, '').trim()
    if (!raw) continue
    const link = pick(block, 'link')
    const pub = pick(block, 'pubDate')
    const guid = pick(block, 'guid')
    const t = parseRssPubDateMs(pub)
    const time = Number.isFinite(t) ? Math.floor(t / 1000) : fetchedAt
    out.push({
      id: guid ? `${idPrefix}-${guid}` : `${idPrefix}-${time}-${raw.slice(0, 40)}`,
      time,
      title: `${label} · ${raw.slice(0, 180)}`,
      link: link || undefined,
      kind: 'headline',
      source,
      summary: raw,
    })
  }
  return out
}

const UA = {
  headers: {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  },
}

/** FinancialJuice public RSS — X/@financialjuice via FxEmbed is often 404/500. */
let financialjuice = []
try {
  const rssRes = await fetch('https://www.financialjuice.com/feed.ashx', UA)
  if (rssRes.ok) {
    financialjuice = parseLabeledRss(
      await rssRes.text(),
      'FJ',
      'FJ',
      'fj',
      16,
      /^FinancialJuice\s*:\s*/i,
    )
  } else {
    console.error('financialjuice status', rssRes.status)
  }
} catch (e) {
  console.error('financialjuice fail', e.message || e)
}

let forexlive = []
try {
  const [newsRes, cbRes] = await Promise.all([
    fetch('https://www.forexlive.com/feed/news', UA),
    fetch('https://www.forexlive.com/feed/centralbank', UA),
  ])
  if (newsRes.ok) {
    forexlive.push(
      ...parseLabeledRss(await newsRes.text(), 'ForexLive', 'ForexLive', 'fl', 14),
    )
  } else {
    console.error('forexlive news status', newsRes.status)
  }
  if (cbRes.ok) {
    forexlive.push(
      ...parseLabeledRss(await cbRes.text(), 'ForexLive', 'ForexLive', 'flcb', 10),
    )
  }
} catch (e) {
  console.error('forexlive fail', e.message || e)
}

let investingExtra = []
try {
  const [fxRes, ecoJpRes] = await Promise.all([
    fetch('https://www.investing.com/rss/news_1.rss', UA),
    fetch('https://jp.investing.com/rss/news_95.rss', UA),
  ])
  if (fxRes.ok) {
    investingExtra.push(
      ...parseLabeledRss(await fxRes.text(), 'Investing', 'Investing', 'inv', 10),
    )
  }
  if (ecoJpRes.ok) {
    investingExtra.push(
      ...parseLabeledRss(await ecoJpRes.text(), 'Investing', 'Investing', 'inveco', 12),
    )
  }
} catch (e) {
  console.error('investing extra fail', e.message || e)
}

const X_ACCOUNTS = [
  { handle: 'ReutersJapan', path: 'id:119603478', label: 'ロイター', slots: 4, printSlots: 1 },
  { handle: 'BloombergJapan', path: 'id:145455082', label: 'ブルームバーグ', slots: 4, printSlots: 1 },
  { handle: 'nikkei', path: 'id:169480493', label: '日経', slots: 3, printSlots: 1 },
  { handle: 'FirstSquawk', path: 'id:3295423333', label: 'FirstSquawk', slots: 2, printSlots: 2 },
  { handle: 'DeItaone', path: 'id:2704294333', label: 'DeItaone', slots: 2, printSlots: 2 },
  { handle: 'LiveSquawk', path: 'id:59393368', label: 'LiveSquawk', slots: 2, printSlots: 2 },
  { handle: 'financialjuice', path: 'id:381696140', label: 'FJ', slots: 2, printSlots: 2 },
  { handle: 'realDonaldTrump', path: 'id:25073877', label: 'トランプ', slots: 2, printSlots: 0 },
  { handle: 'SecScottBessent', path: 'id:1889019333960998912', label: 'ベッセント', slots: 2, printSlots: 0 },
]
const PRINT_RE =
  /\b(CPI|PPI|PCE|NFP|non-?farm|payrolls?|unemployment rate|jobless claims|initial claims|continuing claims|GDP|retail sales|ISM|PMI|durable goods|housing starts|building permits|ADP|consumer price|producer price|personal income|personal spending|trade balance|manufactured goods|JOLTS|average hourly|core inflation|natural gas)\b|雇用統計|失業率|求人|消費者物価|生産者物価|小売売上|住宅着工|耐久財|新規失業|天然ガス|ACTUAL\b|実績/i

let xposts = []
const X_MAX_AGE_SEC = 7 * 24 * 60 * 60
await Promise.all(
  X_ACCOUNTS.map(async (account) => {
    const paths = [account.path, account.handle]
    // Prefer /statuses; fall back to /media when FxEmbed statuses 5xxs.
    const ends = ['statuses', 'media']
    let got = false
    for (const path of paths) {
      if (got) break
      for (const end of ends) {
        try {
          const res = await fetch(
            `https://api.fxtwitter.com/2/profile/${path}/${end}?count=20`,
            { headers: { 'User-Agent': 'Mozilla/5.0 KEHAI-news' } },
          )
          if (!res.ok) {
            console.error('x', account.handle, path, end, res.status)
            continue
          }
          const data = await res.json()
          let results = data.results ?? []
          const floor = fetchedAt - X_MAX_AGE_SEC
          results = results.filter((post) => {
            const t = Number(post.created_timestamp)
            return Number.isFinite(t) && t >= floor
          })
          if (!results.length && end !== 'statuses') continue
          for (const post of results) {
            const text = String(post.text || post.raw_text || '')
              .replace(/\s+/g, ' ')
              .trim()
            if (!text || !post.id || text === '[object Object]') continue
            const relay = post.reposted_by ? '転送 ' : ''
            const title = `${account.label} · ${relay}${text.slice(0, 180)}`
            const time = Number(post.created_timestamp)
            xposts.push({
              id: `x-${post.id}`,
              time: Number.isFinite(time) ? time : fetchedAt,
              title,
              link: post.url || `https://x.com/${account.handle}/status/${post.id}`,
              kind: 'headline',
              source: `X · ${account.label}`,
              summary: text,
            })
          }
          got = true
          break
        } catch (e) {
          console.error('x fail', account.handle, path, end, e.message || e)
        }
      }
    }
  }),
)

const picked = []
const seenX = new Set()
for (const account of X_ACCOUNTS) {
  const rows = xposts
    .filter((h) => h.source === `X · ${account.label}`)
    .sort((a, b) => b.time - a.time)
  const prints = rows.filter((h) => PRINT_RE.test(`${h.summary ?? ''} ${h.title}`))
  const chatter = rows.filter((h) => !PRINT_RE.test(`${h.summary ?? ''} ${h.title}`))
  for (const h of [...prints.slice(0, account.printSlots), ...chatter.slice(0, account.slots)]) {
    if (seenX.has(h.id)) continue
    seenX.add(h.id)
    picked.push(h)
  }
}

let investing = []
try {
  const rssRes = await fetch('https://jp.investing.com/rss/news_1.rss', UA)
  if (rssRes.ok) {
    investing = parseLabeledRss(
      await rssRes.text(),
      'Investing',
      'Investing',
      'invjp',
      12,
    )
  }
} catch (e) {
  console.error('investing fail', e.message || e)
}

const rssHeads = mergeHeadlines([
  financialjuice,
  forexlive,
  investingExtra,
  investing,
  vip,
  reuters,
])
const stripLabel = (t) =>
  t.replace(/^(Reuters|FJ|ForexLive|Investing) · /i, '').trim().toLowerCase()
const seenTitles = new Set(picked.map((h) => stripLabel(h.title)))
const headlines = [
  ...picked,
  ...rssHeads.filter((h) => !seenTitles.has(stripLabel(h.title))),
].slice(0, 40)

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
  investing: investing.length + investingExtra.length,
  financialjuice: financialjuice.length,
  forexlive: forexlive.length,
  x: picked.length,
  fetchedAt,
})
