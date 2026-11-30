import { useEffect, useMemo, useRef } from 'react'
import type { CalendarEvent } from '../lib/newsFeed'
import { translateEventTitle } from '../lib/jaNews'

interface Props {
  events: CalendarEvent[]
  nowMs: number
  loading?: boolean
}

/** Spotlight window: from event time through +3 minutes. */
const SPOTLIGHT_AFTER_MS = 3 * 60_000
const SPOTLIGHT_BEFORE_MS = 15_000

function startOfJstDayMs(nowMs: number): number {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const day = fmt.format(new Date(nowMs)) // YYYY-MM-DD
  return Date.parse(`${day}T00:00:00+09:00`)
}

function fmtHm(tsSec: number): string {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(tsSec * 1000))
}

function impClass(importance: number): string {
  if (importance >= 4) return 'imp-hi'
  if (importance >= 3) return 'imp-mid'
  return 'imp-lo'
}

function pickSpotlight(
  events: CalendarEvent[],
  nowMs: number,
): CalendarEvent | null {
  const scored = events
    .filter((e) => e.kind === 'calendar')
    .map((e) => {
      const t = e.time * 1000
      const from = t - SPOTLIGHT_BEFORE_MS
      const to = t + SPOTLIGHT_AFTER_MS
      if (nowMs < from || nowMs > to) return null
      return { e, dist: Math.abs(nowMs - t) }
    })
    .filter((x): x is { e: CalendarEvent; dist: number } => !!x)
    .sort(
      (a, b) =>
        b.e.importance - a.e.importance || a.dist - b.dist,
    )
  return scored[0]?.e ?? null
}

/** Current live event, else the next upcoming, else the latest past. */
function pickFocusId(
  today: CalendarEvent[],
  spotlight: CalendarEvent | null,
  nowMs: number,
): string | null {
  if (spotlight) return spotlight.id
  const next = today.find(
    (e) => e.time * 1000 + SPOTLIGHT_AFTER_MS >= nowMs,
  )
  if (next) return next.id
  return today[today.length - 1]?.id ?? null
}

/**
 * Slim rail beside the main chart: today's calendar + live
 * previous / forecast / actual spotlight for ~3 minutes at release.
 * Auto-scrolls to the live/next indicator when one finishes.
 */
export function CalendarFocusPanel({ events, nowMs, loading }: Props) {
  const dayStart = startOfJstDayMs(nowMs)
  const dayEnd = dayStart + 86400_000
  const listRef = useRef<HTMLUListElement>(null)
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map())
  const lastFocusRef = useRef<string | null>(null)

  const today = useMemo(() => {
    return events
      .filter(
        (e) =>
          e.kind === 'calendar' &&
          e.time * 1000 >= dayStart &&
          e.time * 1000 < dayEnd,
      )
      .sort(
        (a, b) => a.time - b.time || b.importance - a.importance,
      )
  }, [events, dayStart, dayEnd])

  const spotlight = useMemo(
    () => pickSpotlight(events, nowMs),
    [events, nowMs],
  )

  const focusId = useMemo(
    () => pickFocusId(today, spotlight, nowMs),
    [today, spotlight, nowMs],
  )

  useEffect(() => {
    if (!focusId || focusId === lastFocusRef.current) return
    lastFocusRef.current = focusId
    const el = itemRefs.current.get(focusId)
    if (!el) return
    // Smooth scroll inside the calendar list only.
    el.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    })
  }, [focusId, today.length])

  const remainSec = spotlight
    ? Math.max(
        0,
        Math.ceil(
          (spotlight.time * 1000 + SPOTLIGHT_AFTER_MS - nowMs) / 1000,
        ),
      )
    : 0

  const nextUp =
    !spotlight && focusId
      ? today.find((e) => e.id === focusId)
      : null

  return (
    <aside className="cal-focus" aria-label="本日の経済指標">
      <header className="cal-focus-head">
        <h2>本日の経済指標</h2>
        <p className="cal-focus-lead">
          {loading
            ? '更新中…'
            : spotlight
              ? `発表中 · あと${remainSec}秒`
              : nextUp
                ? `次 ${fmtHm(nextUp.time)}`
                : `${today.length}件 · FF無料`}
        </p>
      </header>

      {spotlight && (
        <div
          className={`cal-spotlight ${impClass(spotlight.importance)}`}
          role="status"
        >
          <div className="cal-spotlight-top">
            <span className="cal-spotlight-time">{fmtHm(spotlight.time)}</span>
            <span className="cal-spotlight-ccy">{spotlight.country}</span>
            <span className="cal-spotlight-title">
              {translateEventTitle(spotlight.title)}
            </span>
          </div>
          <div className="cal-spotlight-figures">
            <div className="cal-fig">
              <span>前回</span>
              <strong>{spotlight.previous ?? '—'}</strong>
            </div>
            <div className="cal-fig">
              <span>予測</span>
              <strong>{spotlight.forecast ?? '—'}</strong>
            </div>
            <div className="cal-fig actual">
              <span>結果</span>
              <strong>{spotlight.actual ?? '待機'}</strong>
            </div>
          </div>
        </div>
      )}

      <ul className="cal-focus-list" ref={listRef}>
        {today.length === 0 && !loading && (
          <li className="cal-focus-empty">本日の対象指標なし</li>
        )}
        {today.map((e) => {
          const live =
            spotlight?.id === e.id ||
            (nowMs >= e.time * 1000 - SPOTLIGHT_BEFORE_MS &&
              nowMs <= e.time * 1000 + SPOTLIGHT_AFTER_MS)
          const isFocus = focusId === e.id
          const done = e.time * 1000 + SPOTLIGHT_AFTER_MS < nowMs
          return (
            <li
              key={e.id}
              ref={(node) => {
                if (node) itemRefs.current.set(e.id, node)
                else itemRefs.current.delete(e.id)
              }}
              className={`cal-focus-item ${impClass(e.importance)}${live ? ' is-live' : ''}${isFocus ? ' is-focus' : ''}${done ? ' is-done' : ''}`}
            >
              <span className="cal-focus-time">{fmtHm(e.time)}</span>
              <span className="cal-focus-ccy">{e.country}</span>
              <span className="cal-focus-title">
                {translateEventTitle(e.title)}
              </span>
              {(e.previous || e.forecast || e.actual) && (
                <span className="cal-focus-meta">
                  {e.previous ? `前 ${e.previous}` : ''}
                  {e.forecast ? ` · 予 ${e.forecast}` : ''}
                  {e.actual ? ` · 結 ${e.actual}` : ''}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
