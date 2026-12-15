import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react'
import {
  huntRemainSec,
  type DeskAnomaly,
} from '../lib/anomalyCause'
import {
  isJstMorningBand,
  type CalendarEvent,
} from '../lib/newsFeed'
import {
  displayCalendarCountry,
  displayCalendarTitle,
} from '../lib/jaNews'

interface Props {
  events: CalendarEvent[]
  nowMs: number
  loading?: boolean
  /** Unix sec when the calendar snapshot was fetched. */
  fetchedAt?: number | null
  /** live-data / ff-live / … */
  source?: string | null
  anomaly?: DeskAnomaly | null
  onDismissAnomaly?: () => void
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

function fmtFetched(fetchedAt: number | null | undefined, nowMs: number): string {
  if (fetchedAt == null) return ''
  const ageMin = Math.max(0, Math.round((nowMs / 1000 - fetchedAt) / 60))
  if (ageMin <= 2) return 'たった今更新'
  if (ageMin < 60) return `${ageMin}分前更新`
  return `${Math.round(ageMin / 60)}時間前更新`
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

function ResultFigures({ e }: { e: CalendarEvent }) {
  return (
    <div className="cal-spotlight-figures cal-result-figures">
      <div className="cal-fig">
        <span>前回</span>
        <strong>{e.previous ?? '—'}</strong>
      </div>
      <div className="cal-fig">
        <span>予測</span>
        <strong>{e.forecast ?? '—'}</strong>
      </div>
      <div className="cal-fig actual">
        <span>結果</span>
        <strong>{e.actual ?? '待機'}</strong>
      </div>
    </div>
  )
}

function EventRow({
  e,
  live,
  isFocus,
  done,
  selected,
  onSelect,
  itemRefs,
}: {
  e: CalendarEvent
  live: boolean
  isFocus: boolean
  done: boolean
  selected: boolean
  onSelect: (id: string) => void
  itemRefs: MutableRefObject<Map<string, HTMLLIElement>>
}) {
  return (
    <li
      ref={(node) => {
        if (node) itemRefs.current.set(e.id, node)
        else itemRefs.current.delete(e.id)
      }}
      className={`cal-focus-item ${impClass(e.importance)}${live ? ' is-live' : ''}${isFocus ? ' is-focus' : ''}${done ? ' is-done' : ''}${selected ? ' is-selected' : ''}`}
    >
      <button
        type="button"
        className="cal-focus-hit"
        onClick={() => onSelect(e.id)}
        aria-expanded={selected}
      >
        <span className="cal-focus-time">{fmtHm(e.time)}</span>
        <span className="cal-focus-ccy">
          {displayCalendarCountry(e.country)}
        </span>
        <span className="cal-focus-title">
          {displayCalendarTitle(e)}
        </span>
        {(e.previous || e.forecast || e.actual) && !selected && (
          <span className="cal-focus-meta">
            {e.previous ? `前 ${e.previous}` : ''}
            {e.forecast ? ` · 予 ${e.forecast}` : ''}
            {e.actual ? ` · 結 ${e.actual}` : ''}
          </span>
        )}
      </button>
      {selected && <ResultFigures e={e} />}
    </li>
  )
}

/**
 * Today's calendar (JST) — morning 7–8 band first; click a row for results.
 * Temporarily replaced by anomaly hunt while a non-indicator shock is live.
 */
export function CalendarFocusPanel({
  events,
  nowMs,
  loading,
  fetchedAt = null,
  source = null,
  anomaly,
  onDismissAnomaly,
}: Props) {
  const dayStart = startOfJstDayMs(nowMs)
  const dayEnd = dayStart + 86400_000
  const listRef = useRef<HTMLUListElement>(null)
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map())
  const lastFocusRef = useRef<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const today = useMemo(() => {
    return events
      .filter(
        (e) =>
          (e.kind === 'calendar' || e.kind === 'speech') &&
          e.time * 1000 >= dayStart &&
          e.time * 1000 < dayEnd,
      )
      .sort(
        (a, b) => a.time - b.time || b.importance - a.importance,
      )
  }, [events, dayStart, dayEnd])

  const morning = useMemo(
    () => today.filter((e) => isJstMorningBand(e.time)),
    [today],
  )
  const rest = useMemo(
    () => today.filter((e) => !isJstMorningBand(e.time)),
    [today],
  )

  const spotlight = useMemo(
    () => pickSpotlight(events, nowMs),
    [events, nowMs],
  )

  const focusId = useMemo(() => {
    if (selectedId) return selectedId
    if (spotlight) return spotlight.id
    const next = today.find(
      (e) => e.time * 1000 + SPOTLIGHT_AFTER_MS >= nowMs,
    )
    if (next) return next.id
    return morning[0]?.id ?? today[0]?.id ?? null
  }, [selectedId, spotlight, today, morning, nowMs])

  useEffect(() => {
    if (!focusId || focusId === lastFocusRef.current) return
    lastFocusRef.current = focusId
    const el = itemRefs.current.get(focusId)
    if (!el) return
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

  const selected =
    (selectedId && today.find((e) => e.id === selectedId)) ||
    spotlight ||
    null

  const ageLabel = fmtFetched(fetchedAt, nowMs)
  const fillAnomaly =
    anomaly != null &&
    anomaly.cause.showPopup &&
    anomaly.huntUntilMs > nowMs
  const huntSec = anomaly ? huntRemainSec(anomaly, nowMs) : 0
  const kindLabel =
    anomaly?.kind === 'mover'
      ? '変動'
      : anomaly?.kind === 'related'
        ? '関連'
        : '急変'

  if (fillAnomaly && anomaly) {
    return (
      <aside
        className="cal-focus cal-focus-anomaly"
        aria-label="異変原因の探索"
      >
        <header className="cal-focus-head">
          <h2>異変探索</h2>
          <p className="cal-focus-lead">
            残{huntSec}秒 · 60秒ブースト探索
          </p>
          <button
            type="button"
            className="cal-anomaly-dismiss"
            aria-label="閉じる"
            onClick={onDismissAnomaly}
          >
            ×
          </button>
        </header>

        <div
          className={`cal-anomaly cal-anomaly-fill ${anomaly.dir === 'UP' ? 'up' : 'down'}`}
          role="alert"
        >
          <div className="cal-anomaly-countdown" aria-live="polite">
            <span className="cal-anomaly-count-num">{huntSec}</span>
            <span className="cal-anomaly-count-unit">秒</span>
          </div>
          <p className="cal-anomaly-head">
            {kindLabel} · {anomaly.pairLabel} ·{' '}
            {anomaly.dir === 'UP' ? '急騰' : '急落'}{' '}
            {anomaly.movePct != null
              ? `5分で${anomaly.movePct.toFixed(2)}%`
              : `${anomaly.pips.toFixed(0)}p`}{' '}
            / {anomaly.label}
          </p>
          <p className="cal-anomaly-summary">{anomaly.cause.summary}</p>
          {anomaly.cause.details.length > 0 && (
            <ul className="cal-anomaly-details">
              {anomaly.cause.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
          <p className="cal-anomaly-note">
            確度
            {anomaly.cause.confidence === 'high'
              ? '高'
              : anomaly.cause.confidence === 'medium'
                ? '中'
                : '低 · 探索中'}
            {anomaly.kind === 'mover'
              ? ' · 変動読み上げは1回'
              : ' · 必要なら再読み上げ'}
            · 60秒以内に更新 · 終了で指標一覧に復帰
          </p>
        </div>
      </aside>
    )
  }

  function renderList(list: CalendarEvent[]) {
    return list.map((e) => {
      const live =
        spotlight?.id === e.id ||
        (nowMs >= e.time * 1000 - SPOTLIGHT_BEFORE_MS &&
          nowMs <= e.time * 1000 + SPOTLIGHT_AFTER_MS)
      const isFocus = focusId === e.id
      const done = e.time * 1000 + SPOTLIGHT_AFTER_MS < nowMs
      return (
        <EventRow
          key={e.id}
          e={e}
          live={live}
          isFocus={isFocus}
          done={done}
          selected={selectedId === e.id}
          onSelect={(id) =>
            setSelectedId((prev) => (prev === id ? null : id))
          }
          itemRefs={itemRefs}
        />
      )
    })
  }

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
                ? `次 ${fmtHm(nextUp.time)} JST`
                : `${today.length}件 · 日本時間`}
          {ageLabel ? ` · ${ageLabel}` : ''}
          {source === 'ff-live' ? ' · 直接取得' : ''}
        </p>
      </header>

      {(selected || spotlight) && (
        <div
          className={`cal-spotlight ${impClass((selected ?? spotlight)!.importance)}`}
          role="status"
        >
          <div className="cal-spotlight-top">
            <span className="cal-spotlight-time">
              {fmtHm((selected ?? spotlight)!.time)}
            </span>
            <span className="cal-spotlight-ccy">
              {displayCalendarCountry((selected ?? spotlight)!.country)}
            </span>
            <span className="cal-spotlight-title">
              {displayCalendarTitle((selected ?? spotlight)!)}
            </span>
          </div>
          <ResultFigures e={(selected ?? spotlight)!} />
          <p className="cal-focus-lead">
            行をクリックで結果を切替 · もう一度で閉じる
          </p>
        </div>
      )}

      <ul className="cal-focus-list" ref={listRef}>
        {today.length === 0 && !loading && (
          <li className="cal-focus-empty">
            本日の対象指標なし（取得不通のときは直接取得に切替）
          </li>
        )}
        {morning.length > 0 && (
          <li className="cal-focus-section" aria-hidden>
            朝 7–8時（日本時間）· {morning.length}件
          </li>
        )}
        {renderList(morning)}
        {rest.length > 0 && morning.length > 0 && (
          <li className="cal-focus-section" aria-hidden>
            それ以降 · {rest.length}件
          </li>
        )}
        {renderList(rest)}
      </ul>
    </aside>
  )
}
