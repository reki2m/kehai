import { useMemo } from 'react'
import type { CalendarEvent, Headline } from '../lib/newsFeed'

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

/**
 * Thin ticker to the right of the JST clock: VIP speeches / fresh high news.
 * Long text auto-scrolls horizontally.
 */
export function SpeechMarquee({ events, headlines, nowMs }: Props) {
  const items = useMemo(() => {
    const from = nowMs / 1000 - 6 * 3600
    const to = nowMs / 1000 + 6 * 3600
    const speeches = events
      .filter(
        (e) =>
          e.kind === 'speech' &&
          e.time >= from &&
          e.time <= to,
      )
      .sort(
        (a, b) =>
          Math.abs(a.time * 1000 - nowMs) - Math.abs(b.time * 1000 - nowMs) ||
          b.importance - a.importance,
      )
      .slice(0, 4)
      .map((e) => ({
        id: e.id,
        text: `要人 ${e.country} ${e.title}`,
        importance: e.importance,
      }))

    if (speeches.length) return speeches

    const fresh = headlines.filter(
      (h) => h.time * 1000 >= nowMs - 6 * 3600_000,
    )
    const reuters = fresh.filter((h) => h.source === 'Reuters').slice(0, 4)
    const pick = (reuters.length ? reuters : fresh).slice(0, 4)
    return pick.map((h) => ({
      id: h.id,
      text: h.title,
      importance: (h.source === 'Reuters' ? 4 : 2) as 2 | 4,
    }))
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
