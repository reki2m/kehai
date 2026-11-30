import { useMemo } from 'react'
import type { CalendarEvent, Headline } from '../lib/newsFeed'
import { translateEventTitle } from '../lib/jaNews'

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
  return title
    .replace(/^Reuters ·\s*/i, '')
    .replace(/\s*[-–—]\s*Reuters\s*$/i, '')
    .replace(/\s*\|\s*ロイター\s*$/i, '')
    .trim()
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

    const out: { id: string; text: string; importance: number }[] = []

    // Prefer article content for the active VIP (e.g. Lagarde) over bare calendar labels.
    for (const h of related.slice(0, 5)) {
      const who =
        VIP_KEYS.find((v) => h.title.includes(v.ja) || new RegExp(`\\b${v.en}\\b`, 'i').test(h.title))
          ?.ja ?? '要人'
      out.push({
        id: h.id,
        text: `要人 ${who}｜${displayHeadline(h.title)}`,
        importance: h.source === 'Reuters' ? 4 : 3,
      })
    }

    if (!out.length && speeches.length) {
      for (const e of speeches.slice(0, 3)) {
        out.push({
          id: e.id,
          text: `要人予定 ${e.country} ${translateEventTitle(e.title)}`,
          importance: e.importance,
        })
      }
    }

    if (!out.length) {
      for (const h of headlines
        .filter((x) => x.time * 1000 >= nowMs - 6 * 3600_000)
        .slice(0, 4)) {
        out.push({
          id: h.id,
          text: displayHeadline(h.title),
          importance: h.source === 'Reuters' ? 4 : 2,
        })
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

  return (
    <div
      className={`speech-marquee ${impClass(topImp)}`}
      title={line}
      aria-label="要人発言・注目ニュース"
    >
      <div className="speech-marquee-track">
        <span>{line}</span>
        <span aria-hidden>{line}</span>
      </div>
    </div>
  )
}
