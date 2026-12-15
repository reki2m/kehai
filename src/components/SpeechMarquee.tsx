import { useMemo } from 'react'
import {
  scoreHeadlineImportance,
  type CalendarEvent,
  type Headline,
} from '../lib/newsFeed'
import { accountLabelJa, translateHeadline } from '../lib/jaHeadline'
import { cachedJa, needsMachine, useJaHeadlines } from '../lib/jaMachine'
import {
  displayCalendarCountry,
  displayCalendarTitle,
} from '../lib/jaNews'
import { isBandWorthy } from '../lib/newsLearn'
import { OFFICIAL_X_LABELS, SQUAWK_X_LABELS } from '../lib/xFeed'

/** How long a Trump / Bessent post stays on the band after it arrives. */
const OFFICIAL_BAND_SEC = 20 * 60
/** Label a post 新着 only while it is still inside the 5 second arrival window. */
const OFFICIAL_FRESH_SEC = 5

interface Props {
  events: CalendarEvent[]
  headlines: Headline[]
  nowMs: number
}

function impClass(importance: number): string {
  if (importance >= 4) return 'imp-hi'
  if (importance >= 3) return 'imp-mid'
  return 'imp-lo'
}

const VIP_KEYS: { en: string; ja: string }[] = [
  { en: 'Lagarde', ja: 'ラガルド' },
  { en: 'Powell', ja: 'パウエル' },
  { en: 'Ueda', ja: '植田' },
  { en: 'Bailey', ja: 'ベイリー' },
  { en: 'Nagel', ja: 'ナーゲル' },
  { en: 'Bowman', ja: 'ボウマン' },
  { en: 'Pill', ja: 'ピル' },
  { en: 'Breeden', ja: 'ブリーデン' },
  { en: 'Mann', ja: 'マン' },
  { en: 'Schnabel', ja: 'シュナーベル' },
  { en: 'Waller', ja: 'ウォラー' },
]

function speechKeys(title: string): string[] {
  const keys: string[] = []
  for (const v of VIP_KEYS) {
    if (title.includes(v.ja) || new RegExp(`\\b${v.en}\\b`, 'i').test(title)) {
      keys.push(v.ja, v.en)
    }
  }
  if (/ECB|欧州中銀|ユーロ/i.test(title)) keys.push('ECB', '欧州中銀', 'ラガルド')
  if (/BOJ|日銀/i.test(title)) keys.push('日銀', '植田', 'BOJ')
  if (/Fed|FOMC|FRB/i.test(title)) keys.push('FRB', 'FOMC', 'パウエル')
  return [...new Set(keys)]
}

function headlineMatches(h: Headline, keys: string[]): boolean {
  const t = h.title
  return keys.some((k) => t.includes(k))
}

export interface MarqueeItem {
  id: string
  text: string
  importance: number
}

function officialBody(
  title: string,
  label: string,
  show: (title: string) => string = translateHeadline,
): string {
  const full = show(title)
  const jaLabel = accountLabelJa(label)
  const body = full
    .replace(new RegExp(`^${jaLabel}\\s*·\\s*`), '')
    .replace(new RegExp(`^${label}\\s*·\\s*`), '')
    .replace(/^転送\s*/, '')
    .trim()
  return body.length > 140 ? `${body.slice(0, 138)}…` : body
}

/** How long a squawk headline stays on the band. */
const SQUAWK_BAND_SEC = 10 * 60

function bandItems(
  headlines: Headline[],
  nowMs: number,
  labels: readonly string[],
  windowSec: number,
  perLabel: number,
  show: (title: string) => string = translateHeadline,
): MarqueeItem[] {
  const now = nowMs / 1000
  const rows = labels.flatMap((label) =>
    headlines
      .filter(
        (h) =>
          (h.source === `X · ${label}` || h.source === label) &&
          isBandWorthy(h.title) &&
          now - h.time <= windowSec &&
          h.time <= now + 60,
      )
      .sort((a, b) => b.time - a.time)
      .slice(0, perLabel)
      .map((h) => ({ h, label })),
  ).sort((a, b) => b.h.time - a.h.time)
  const out: MarqueeItem[] = []
  for (const { h, label } of rows) {
    if (needsMachine(h.title) && !cachedJa(h.title)) continue
    const body = officialBody(h.title, label, show)
    if (needsMachine(body)) continue
    const fresh = now - h.time <= OFFICIAL_FRESH_SEC
    out.push({
      id: h.id,
      text: `${fresh ? '新着 ' : ''}${accountLabelJa(label)}｜${body}`,
      importance: scoreHeadlineImportance(h.title),
    })
  }
  return out
}

/** Newest Trump / Bessent posts, newest first. These lead the band. */
export function officialBandItems(
  headlines: Headline[],
  nowMs: number,
  show?: (title: string) => string,
): MarqueeItem[] {
  return bandItems(headlines, nowMs, OFFICIAL_X_LABELS, OFFICIAL_BAND_SEC, 2, show)
}

/** Latest squawk posts for the same band. */
export function squawkBandItems(
  headlines: Headline[],
  nowMs: number,
  show?: (title: string) => string,
): MarqueeItem[] {
  return bandItems(headlines, nowMs, SQUAWK_X_LABELS, SQUAWK_BAND_SEC, 1, show)
}

/**
 * Full mid-span ticker: VIP schedule + article content (not bare "Speaks").
 */
export function SpeechMarquee({ events, headlines, nowMs }: Props) {
  const ja = useJaHeadlines(headlines.map((h) => h.title))
  const items = useMemo(() => {
    const from = nowMs / 1000 - 12 * 3600
    const to = nowMs / 1000 + 12 * 3600
    const speeches = events
      .filter(
        (e) => e.kind === 'speech' && e.time >= from && e.time <= to,
      )
      .sort(
        (a, b) =>
          Math.abs(a.time * 1000 - nowMs) - Math.abs(b.time * 1000 - nowMs) ||
          b.importance - a.importance,
      )

    const keys = speeches.flatMap((e) => speechKeys(e.title))
    const uniqKeys = [...new Set(keys)]

    const related = headlines
      .filter((h) => h.time * 1000 >= nowMs - 36 * 3600_000)
      .filter((h) =>
        uniqKeys.length
          ? headlineMatches(h, uniqKeys)
          : h.source === 'Reuters' || /要人|総裁|議長|ECB|日銀|FRB|FOMC/.test(h.title),
      )
      .sort((a, b) => b.time - a.time)

    const out: MarqueeItem[] = []
    const seen = new Set<string>()

    const push = (id: string, text: string, importance: number) => {
      if (seen.has(id)) return
      seen.add(id)
      out.push({ id, text, importance })
    }

    const officials = officialBandItems(headlines, nowMs, ja.show)
    const squawk = squawkBandItems(headlines, nowMs, ja.show)
    for (const item of officials) push(item.id, item.text, item.importance)
    for (const item of squawk) push(item.id, item.text, item.importance)
    const bandIds = new Set([...officials, ...squawk].map((item) => item.id))

    // Prefer article content for the active VIP (e.g. Lagarde) over bare calendar labels.
    for (const h of related.slice(0, 5)) {
      if (!isBandWorthy(h.title)) continue
      if (needsMachine(h.title) && !cachedJa(h.title)) continue
      const line = ja.show(h.title)
      if (needsMachine(line)) continue
      const who = VIP_KEYS.find(
        (v) =>
          h.title.includes(v.ja) ||
          new RegExp(`\\b${v.en}\\b`, 'i').test(h.title),
      )?.ja
      // Avoid 「要人 要人｜…」 when the VIP name is unknown.
      const tag = who ? `要人 ${who}` : '要人'
      push(h.id, `${tag}｜${line}`, scoreHeadlineImportance(h.title))
    }

    for (const h of headlines
      .filter((x) => x.time * 1000 >= nowMs - 18 * 3600_000)
      .filter((x) => !bandIds.has(x.id))
      .filter((x) => isBandWorthy(x.title))
      .slice(0, 4)) {
      if (needsMachine(h.title) && !cachedJa(h.title)) continue
      const line = ja.show(h.title)
      if (needsMachine(line)) continue
      push(`hi-${h.id}`, `重大｜${line}`, scoreHeadlineImportance(h.title))
    }

    if (!out.length && speeches.length) {
      for (const e of speeches.filter((x) => x.importance >= 4).slice(0, 3)) {
        push(
          e.id,
          `要人予定 ${displayCalendarCountry(e.country)} ${displayCalendarTitle(e)}`,
          e.importance,
        )
      }
    }

    return out
  }, [events, headlines, nowMs, ja.tick, ja.show])

  if (!items.length) {
    return (
      <div className="speech-marquee is-empty" aria-hidden>
        <span>要人発言待機</span>
      </div>
    )
  }

  const line = items.map((i) => i.text).join('　　·　　')
  const topImp = Math.max(...items.map((i) => i.importance))
  const officialLead = items.find((i) =>
    /^(新着 )?(トランプ|ベッセント|ファーストスクワーク|デルタワン|ライブスクワーク|フィナンシャルジュース|FXストリート|インベスティングライブ|フォレックスライブ|インベスティング|FRB|ECB|日銀)｜/.test(
      i.text,
    ),
  )

  return (
    <div
      className={`speech-marquee ${impClass(topImp)}`}
      aria-label="要人発言・注目ニュース"
    >
      <div key={officialLead?.id ?? 'band'} className="speech-marquee-track">
        <span>{line}</span>
        <span aria-hidden>{line}</span>
      </div>
    </div>
  )
}
