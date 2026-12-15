import type { CalendarEvent } from './newsFeed'

export interface StatPrint {
  country: 'USD' | 'JPY' | 'EUR' | 'GBP'
  topic: string
  actual: string
  /** When set, the calendar title must mention this period. */
  period?: 'yy' | 'mm'
  core: boolean
}

const TOPICS: {
  key: string
  textRe: RegExp
  titleRe: RegExp
}[] = [
  {
    key: 'claims',
    textRe: /失業保険申請|jobless claims|initial claims|unemployment claims/i,
    titleRe: /失業保険|Unemployment Claims|Jobless/i,
  },
  {
    key: 'ism-svc',
    textRe: /ISM\s*非製造|ISM Services/i,
    titleRe: /ISM非製造|ISM Services/i,
  },
  {
    key: 'ism-mfg',
    textRe: /ISM\s*製造|ISM Manufacturing/i,
    titleRe: /ISM製造|ISM Manufacturing/i,
  },
  {
    key: 'nfp',
    textRe: /雇用統計|非農業|non-?farm|payrolls/i,
    titleRe: /雇用統計|Non-?Farm|Payroll/i,
  },
  {
    key: 'cpi',
    textRe: /消費者物価|\bCPI\b/i,
    titleRe: /消費者物価|\bCPI\b/i,
  },
  {
    key: 'ppi',
    textRe: /生産者物価|\bPPI\b/i,
    titleRe: /生産者物価|\bPPI\b/i,
  },
  {
    key: 'pce',
    textRe: /\bPCE\b/,
    titleRe: /\bPCE\b/,
  },
  {
    key: 'gdp',
    textRe: /\bGDP\b|国内総生産/,
    titleRe: /\bGDP\b|国内総生産/,
  },
  {
    key: 'unemp',
    textRe: /失業率|unemployment rate/i,
    titleRe: /失業率|Unemployment Rate/i,
  },
  {
    key: 'retail',
    textRe: /小売売上|retail sales/i,
    titleRe: /小売|Retail Sales/i,
  },
  {
    key: 'gas',
    textRe: /天然ガス|natural gas/i,
    titleRe: /天然ガス|Natural Gas/i,
  },
]

function norm(s: string): string {
  return s.normalize('NFKC')
}

function detectCountry(text: string): StatPrint['country'] | null {
  if (/天然ガス|natural gas/i.test(text)) return 'USD'
  if (/^米|[^日]米(?!国)|(?:^|\s)(?:US|U\.S\.)\b/i.test(text)) return 'USD'
  if (/欧州|ユーロ圏|\b(?:EZ|EUROZONE|EURO AREA)\b/i.test(text)) return 'EUR'
  if (/英国|\b(?:UK|BRITAIN)\b/i.test(text)) return 'GBP'
  if (/^日(?!米)|日本|\bJAPAN\b/i.test(text)) return 'JPY'
  return null
}

function detectPeriod(text: string): StatPrint['period'] {
  if (/前年比|y\/y|yoy/i.test(text)) return 'yy'
  if (/前月比|m\/m|mom/i.test(text)) return 'mm'
  return undefined
}

function firstFigure(text: string, window: string): string | null {
  const re = /([+-]?\d+(?:\.\d+)?)(\s*%|％|万件|万人|\s*BCF|\s*K)?/gi
  for (const m of window.matchAll(re)) {
    const at = (m.index ?? 0) + m[1].length
    const next = window.slice(at, at + 2)
    // 11月 / 1960年 / 9カ月 are dates, not the print.
    if (/^[月年日]/.test(next) || next.startsWith('カ月') || next.startsWith('ヶ月')) {
      continue
    }
    if (/^(?:19|20)\d{2}$/.test(m[1]!)) continue
    return formatFigure(text, m[1]!, m[2])
  }
  return null
}

function figureNear(text: string, topicRe: RegExp): string | null {
  const hit = topicRe.exec(text)
  if (!hit) return null
  return firstFigure(text, text.slice(hit.index, hit.index + 56))
}

function formatFigure(text: string, value: string, unit?: string): string {
  const u = (unit ?? '').replace(/\s+/g, '')
  if (u === '％') return `${value}%`
  if (/BCF/i.test(u) || /天然ガス|natural gas/i.test(text)) {
    const down = /減少|低下|dropped|fell|decline|draw/i.test(text)
    const up = /増加|上昇|rose|build|added/i.test(text)
    const n = value.replace(/^[+-]/, '')
    if (down) return `-${n}B`
    if (up) return `+${n}B`
    return `${value}B`
  }
  if (u) return `${value}${u}`
  return value
}

/** Pull a release figure out of a wire or squawk post. */
export function parseStatPrint(raw: string): StatPrint | null {
  const text = norm(raw)
  const country = detectCountry(text)
  if (!country) return null

  const actualClause = text.match(
    /\bACTUAL\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)(\s*%|\s*K|\s*B|\s*BCF)?/i,
  )
  for (const topic of TOPICS) {
    if (!topic.textRe.test(text)) continue
    // 非製造 must not also match the 製造 topic.
    if (topic.key === 'ism-mfg' && /ISM\s*非製造|ISM Services/i.test(text)) {
      continue
    }
    let actual: string | null = null
    if (actualClause) {
      actual = formatFigure(text, actualClause[1]!, actualClause[2])
    } else {
      actual = figureNear(text, topic.textRe)
    }
    if (!actual) continue
    return {
      country,
      topic: topic.key,
      actual,
      period: detectPeriod(text),
      core: /コア|\bCore\b/i.test(text),
    }
  }
  return null
}

function periodOk(title: string, period: StatPrint['period']): boolean {
  if (!period) return true
  if (period === 'yy') return /前年|y\/y/i.test(title)
  return /前月|m\/m/i.test(title)
}

function eventMatches(e: CalendarEvent, print: StatPrint, text: string): boolean {
  if (e.kind !== 'calendar' || e.country !== print.country) return false
  const topic = TOPICS.find((t) => t.key === print.topic)
  if (!topic || !topic.titleRe.test(e.title)) return false
  if (print.topic === 'ism-mfg' && /非製造|Services/i.test(e.title)) return false
  if (print.topic === 'cpi' || print.topic === 'ppi' || print.topic === 'pce') {
    const coreTitle = /コア|\bCore\b/i.test(e.title)
    if (print.core !== coreTitle) return false
    if (!periodOk(e.title, print.period)) return false
  }
  if (print.topic === 'nfp' && /失業率|Unemployment Rate/i.test(e.title) && !/雇用統計|Non-?Farm|Payroll/i.test(text)) {
    return false
  }
  return true
}

/**
 * Fill empty calendar actuals from X posts that name the release.
 * Two events at the same minute without a period word are left alone.
 */
export function applyStatPrints(
  events: CalendarEvent[],
  headlines: { source?: string; summary?: string; title: string; time: number }[],
): CalendarEvent[] {
  let next = events
  for (const h of headlines) {
    // X wires + fast RSS — same ACTUAL language feeds empty calendar cells.
    const src = h.source ?? ''
    if (
      !src.startsWith('X') &&
      src !== 'FJ' &&
      src !== 'ForexLive' &&
      src !== 'Investing' &&
      src !== 'Reuters'
    ) {
      continue
    }
    const text = h.summary || h.title
    const print = parseStatPrint(text)
    if (!print) continue
    const cands = next.filter(
      (e) =>
        !e.actual &&
        eventMatches(e, print, text) &&
        Math.abs(e.time - h.time) <= 6 * 3600,
    )
    if (!cands.length) continue
    cands.sort(
      (a, b) => Math.abs(a.time - h.time) - Math.abs(b.time - h.time),
    )
    const closest = cands[0]!
    const tied = cands.filter((e) => Math.abs(e.time - closest.time) < 90)
    if (tied.length > 1) continue
    next = next.map((e) =>
      e.id === closest.id ? { ...e, actual: print.actual } : e,
    )
  }
  return next
}
