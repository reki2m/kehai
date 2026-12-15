/**
 * Pull release figures from jp.investing.com economic calendar.
 * FF/live-data snapshots no longer carry `actual`, so the desk merges
 * Investing 結果 onto matching calendar rows.
 */
import type { CalendarEvent } from './newsFeed'
import { displayCalendarTitle } from './jaNews'

export type InvestingPrint = {
  /** America/New_York wall time HH:MM on the calendar day. */
  hm: string
  country: 'USD' | 'JPY' | 'EUR' | 'GBP' | 'AUD'
  /** Investing flag code (DE vs EU) — keeps eurozone prints distinct. */
  region: string
  title: string
  actual?: string
  forecast?: string
  previous?: string
  /** Unix sec when date header + hm resolve. */
  time?: number
}

const CCY: Record<string, InvestingPrint['country'] | undefined> = {
  US: 'USD',
  JP: 'JPY',
  EU: 'EUR',
  EZ: 'EUR',
  EMU: 'EUR',
  DE: 'EUR',
  FR: 'EUR',
  IT: 'EUR',
  ES: 'EUR',
  UK: 'GBP',
  GB: 'GBP',
  AU: 'AUD',
}

/** Reader proxy — Cloudflare blocks datacenter IPs on investing.com itself. */
export const INVESTING_CAL_READER =
  'https://r.jina.ai/https://jp.investing.com/economic-calendar/'

const EMPTY = new Set(['', '-', '—', '－', 'n/a', 'N/A', '待', '待機'])

function cleanFig(raw: string | undefined | null): string | undefined {
  if (raw == null) return undefined
  const v = raw.replace(/\s+/g, '').trim()
  if (!v || EMPTY.has(v)) return undefined
  return v
}

export function normCalTitle(title: string): string {
  return title
    .normalize('NFKC')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[・·\s_\-–—]/g, '')
    .toLowerCase()
}

/** Shared topic tokens so EN FF ids match JP Investing titles. */
const TOPIC_ALIASES: [RegExp, string][] = [
  [/core\s*ppi|コアppi|コア生産者物価/i, 'coreppi'],
  [/\bppi\b|生産者物価|卸売物価/i, 'ppi'],
  [/core\s*cpi|コアcpi|コア消費者物価/i, 'corecpi'],
  [/\bcpi\b|消費者物価|hicp/i, 'cpi'],
  [/non-?farm|nfp|雇用統計|非農業/i, 'nfp'],
  [/unemployment\s*rate|失業率/i, 'unemp'],
  [/claimant|jobless\s*claims|失業保険|新規失業/i, 'claims'],
  [/retail\s*sales|小売売上/i, 'retail'],
  [/gdp|国内総生産/i, 'gdp'],
  [/\bism\b.*serv|非製造/i, 'ismsvc'],
  [/\bism\b|製造.*景気/i, 'ism'],
  [/\bpmi\b|購買担当/i, 'pmi'],
  [/empire|ニューヨーク連銀/i, 'empire'],
  [/zew.*current|現在の.*zew|zewの状況/i, 'zewcur'],
  [/zew/i, 'zew'],
  [/adp/i, 'adp'],
  [/trade\s*balance|貿易収支/i, 'trade'],
  [/industrial\s*production|鉱工業生産|工業生産/i, 'indprod'],
  [/housing\s*starts|住宅着工(?!許可)/i, 'starts'],
  [/building\s*permits|住宅着工許可/i, 'permits'],
  [/natural\s*gas|天然ガス/i, 'gas'],
  [/crude|原油在庫/i, 'crude'],
]

export function topicKey(title: string): string | null {
  const t = title.normalize('NFKC')
  for (const [re, key] of TOPIC_ALIASES) {
    if (re.test(t)) return key
  }
  return null
}

/** yy / mm / null — reject cross-period CPI/PPI matches. */
export function periodKey(title: string): 'yy' | 'mm' | null {
  const t = title.normalize('NFKC')
  if (/前年|y\/y|yoy|年率/i.test(t)) return 'yy'
  if (/前月|m\/m|mom|前週|w\/w/i.test(t)) return 'mm'
  return null
}

function titleScore(a: string, b: string): number {
  const na = normCalTitle(a)
  const nb = normCalTitle(b)
  if (!na || !nb) return 0
  const pa = periodKey(a)
  const pb = periodKey(b)
  if (pa && pb && pa !== pb) return 0

  if (na === nb) return 1
  if (na.includes(nb) || nb.includes(na)) return 0.85
  const ta = topicKey(a)
  const tb = topicKey(b)
  if (ta && tb && ta === tb) {
    // Topic-only matches need a period agreement when either side has one.
    if ((pa || pb) && pa !== pb) return 0
    return 0.72
  }
  // token overlap on 2+ char JP / 4+ char EN
  const toks = (s: string) =>
    new Set(
      (s.match(/[\u3040-\u30ff\u4e00-\u9fff]{2,}|[a-z0-9]{4,}/gi) ?? []).map(
        (x) => x.toLowerCase(),
      ),
    )
  const A = toks(na)
  const B = toks(nb)
  if (!A.size || !B.size) return 0
  let hit = 0
  for (const t of A) if (B.has(t)) hit += 1
  return hit / Math.min(A.size, B.size)
}

/** Parse Jina markdown table from jp.investing.com/economic-calendar. */
export function parseInvestingCalendarMarkdown(md: string): InvestingPrint[] {
  const dateM = md.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
  const y = dateM ? Number(dateM[1]) : null
  const mo = dateM ? Number(dateM[2]) : null
  const d = dateM ? Number(dateM[3]) : null

  const rowRe =
    /\|\s*\d{1,2}:\d{2}\s+[A-Z]{2}\s*\|\s*(\d{1,2}:\d{2})\s*\|\s*([A-Z]{2})\s*\|\s*\[([^\]]+)\]\([^)]+\)\s*(?:結果:\s*([^\s|]*))?\s*(?:予想:\s*([^\s|]*))?\s*(?:前日終値:\s*([^\s|]*))?/g

  const out: InvestingPrint[] = []
  for (const m of md.matchAll(rowRe)) {
    const hm = m[1]!
    const ccy = CCY[m[2]!]
    if (!ccy) continue
    const title = m[3]!.trim()
    if (!title) continue
    const actual = cleanFig(m[4])
    const forecast = cleanFig(m[5])
    const previous = cleanFig(m[6])
    const time =
      y != null && mo != null && d != null
        ? etWallToUnix(y, mo, d, hm)
        : undefined
    out.push({
      hm,
      country: ccy,
      region: m[2]!,
      title,
      actual,
      forecast,
      previous,
      time,
    })
  }
  return out
}

/** Convert America/New_York wall time to unix seconds (handles EST/EDT). */
export function etWallToUnix(
  year: number,
  month: number,
  day: number,
  hm: string,
): number | undefined {
  const [hh, mm] = hm.split(':').map(Number)
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return undefined
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${year}-${pad(month)}-${pad(day)}T${pad(hh)}:${pad(mm)}:00`
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  for (const off of ['-05:00', '-04:00'] as const) {
    const ms = Date.parse(`${stamp}${off}`)
    if (!Number.isFinite(ms)) continue
    const parts = Object.fromEntries(
      fmt.formatToParts(new Date(ms)).map((p) => [p.type, p.value]),
    )
    const wallH = Number(parts.hour === '24' ? 0 : parts.hour)
    const wallM = Number(parts.minute)
    if (
      Number(parts.year) === year &&
      Number(parts.month) === month &&
      Number(parts.day) === day &&
      wallH === hh &&
      wallM === mm
    ) {
      return Math.floor(ms / 1000)
    }
  }
  return undefined
}

export async function fetchInvestingPrints(
  signal?: AbortSignal,
): Promise<InvestingPrint[]> {
  const res = await fetch(INVESTING_CAL_READER, {
    signal: signal ?? AbortSignal.timeout(20_000),
    headers: { Accept: 'text/plain' },
  })
  if (!res.ok) throw new Error(`investing calendar ${res.status}`)
  const md = await res.text()
  return parseInvestingCalendarMarkdown(md)
}

/**
 * Fill empty actual (and missing forecast/previous) from Investing prints.
 * Keeps the desk event id/time; only overlays figures.
 */
export function mergeInvestingActuals(
  events: CalendarEvent[],
  prints: InvestingPrint[],
): CalendarEvent[] {
  if (!prints.length) return events
  const used = new Set<number>()
  return events.map((e) => {
    if (e.kind !== 'calendar') return e
    const deskTitle = displayCalendarTitle(e)
    let bestI = -1
    let bestScore = 0
    const en = e.id.replace(/^\d+-[A-Z]{3}-/, '')
    const wantsGerman = /ドイツ|german/i.test(`${deskTitle} ${en}`)
    for (let i = 0; i < prints.length; i++) {
      if (used.has(i)) continue
      const p = prints[i]!
      if (p.country !== e.country) continue
      if (!p.actual && !p.forecast && !p.previous) continue
      // Keep DE/ES/FR national euro prints from stealing EZ-wide desk rows.
      if (p.country === 'EUR') {
        const blob = `${deskTitle} ${en} ${p.title}`
        if (/zew|ifo|wpi|卸売/i.test(blob)) {
          const printDe = p.region === 'DE' || /ドイツ|german/i.test(p.title)
          if (wantsGerman !== printDe) continue
        }
        const wantsEs = /スペイン|spanish/i.test(`${deskTitle} ${en}`)
        const printEs = p.region === 'ES' || /スペイン|spanish/i.test(p.title)
        if (/cpi|hicp|消費者物価/i.test(blob) && wantsEs !== printEs) continue
        const wantsFr = /フランス|french/i.test(`${deskTitle} ${en}`)
        const printFr = p.region === 'FR' || /フランス|french/i.test(p.title)
        if (/pmi|cpi|消費者/i.test(blob) && wantsFr !== printFr) continue
      }
      let score = titleScore(deskTitle, p.title)
      if (score < 0.55) {
        score = Math.max(score, titleScore(en, p.title))
      }
      if (p.time != null && Math.abs(p.time - e.time) <= 3 * 3600) {
        score += 0.15
      } else if (p.time != null && Math.abs(p.time - e.time) > 20 * 3600) {
        score -= 0.2
      }
      if (score > bestScore) {
        bestScore = score
        bestI = i
      }
    }
    if (bestI < 0 || bestScore < 0.6) return e
    used.add(bestI)
    const p = prints[bestI]!
    return {
      ...e,
      actual: e.actual || p.actual,
      forecast: e.forecast || p.forecast,
      previous: e.previous || p.previous,
    }
  })
}
