import { useMemo } from 'react'
import {
  scoreHeadlineImportance,
  type CalendarEvent,
  type Headline,
} from '../lib/newsFeed'
import { accountLabelJa, translateHeadline } from '../lib/jaHeadline'
import { translateEventTitle } from '../lib/jaNews'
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

function displayHeadline(title: string): string {
  return translateHeadline(
    title
      .replace(/^Reuters ·\s*/i, '')
      .replace(/\s*[-–—]\s*Reuters\s*$/i, '')
      .replace(/\s*\|\s*ロイター\s*$/i, '')
      .trim(),
  )
}

export interface MarqueeItem {
  id: string
  text: string
  importance: number
}

function officialBody(title: string, label: string): string {
  const body = translateHeadline(
    title.replace(new RegExp(`^${label}\\s*·\\s*`), '').trim(),
  )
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
): MarqueeItem[] {
  const now = nowMs / 1000
  const rows = labels.flatMap((label) =>
    headlines
      .filter(
        (h) =>
          h.source === `X · ${label}` &&
          now - h.time <= windowSec &&
          h.time <= now + 60,
      )
      .sort((a, b) => b.time - a.time)
      .slice(0, perLabel)
      .map((h) => ({ h, label })),
  ).sort((a, b) => b.h.time - a.h.time)
  return rows.map(({ h, label }) => {
    const fresh = now - h.time <= OFFICIAL_FRESH_SEC
    return {
      id: h.id,
      text: `${fresh ? '新着 ' : ''}${accountLabelJa(label)}｜${officialBody(h.title, label)}`,
      importance: Math.max(4, scoreHeadlineImportance(h.title)),
    }
  })
}

/** Newest Trump / Bessent posts, newest first. These lead the band. */
export function officialBandItems(
  headlines: Headline[],
  nowMs: number,
): MarqueeItem[] {
  return bandItems(headlines, nowMs, OFFICIAL_X_LABELS, OFFICIAL_BAND_SEC, 2)
}

/** Latest squawk posts for the same band. */
export function squawkBandItems(headlines: Headline[], nowMs: number): MarqueeItem[] {
  return bandItems(headlines, nowMs, SQUAWK_X_LABELS, SQUAWK_BAND_SEC, 1)
}

/**
 * Full mid-span ticker: VIP schedule + article content (not bare "Speaks").
 */
export function SpeechMarquee({ events, headlines, nowMs }: Props) {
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

    const officials = officialBandItems(headlines, nowMs)
    const squawk = squawkBandItems(headlines, nowMs)
    for (const item of officials) push(item.id, item.text, item.importance)
    for (const item of squawk) push(item.id, item.text, item.importance)
    const bandIds = new Set([...officials, ...squawk].map((item) => item.id))

    // Prefer article content for the active VIP (e.g. Lagarde) over bare calendar labels.
    for (const h of related.slice(0, 5)) {
      const who =
        VIP_KEYS.find((v) => h.title.includes(v.ja) || new RegExp(`\\b${v.en}\\b`, 'i').test(h.title))
          ?.ja ?? '要人'
      push(
        h.id,
        `要人 ${who}｜${displayHeadline(h.title)}`,
        Math.max(4, scoreHeadlineImportance(h.title)),
      )
    }

    // Major headlines fill the same ticker (本日の指標/最新ニュースと役割分担).
    for (const h of headlines
      .filter((x) => x.time * 1000 >= nowMs - 18 * 3600_000)
      .filter((x) => !bandIds.has(x.id))
      .filter((x) => scoreHeadlineImportance(x.title) >= 4)
      .slice(0, 4)) {
      push(
        `hi-${h.id}`,
        `重大｜${displayHeadline(h.title)}`,
        scoreHeadlineImportance(h.title),
      )
    }

    if (!out.length && speeches.length) {
      for (const e of speeches.slice(0, 3)) {
        push(
          e.id,
          `要人予定 ${e.country} ${translateEventTitle(e.title)}`,
          e.importance,
        )
      }
    }

    if (!out.length) {
      for (const h of headlines
        .filter((x) => x.time * 1000 >= nowMs - 6 * 3600_000)
        .slice(0, 4)) {
        push(
          h.id,
          displayHeadline(h.title),
          scoreHeadlineImportance(h.title),
        )
      }
    }

    return out
  }, [events, headlines, nowMs])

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
    /^(新着 )?(トランプ|ベッセント|ファーストスクワーク|デルタワン|ライブスクワーク|フィナンシャルジュース)｜/.test(
      i.text,
    ),
  )

  return (
    <div
      className={`speech-marquee ${impClass(topImp)}`}
      title={line}
      aria-label="要人発言・注目ニュース"
    >
      <div key={officialLead?.id ?? 'band'} className="speech-marquee-track">
        <span>{line}</span>
        <span aria-hidden>{line}</span>
      </div>
    </div>
  )
}
