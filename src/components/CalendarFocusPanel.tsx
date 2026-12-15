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
import type { CalendarEvent } from '../lib/newsFeed'
import { translateHeadline } from '../lib/jaHeadline'
import {
  displayCalendarCountry,
  displayCalendarTitle,
} from '../lib/jaNews'
import { nyDeskDayBounds } from '../lib/nyDeskDay'

function jaCauseLine(s: string): string {
  return translateHeadline(s)
}

interface Props {
  events: CalendarEvent[]
  nowMs: number
  loading?: boolean
  fetchedAt?: number | null
  source?: string | null
  anomaly?: DeskAnomaly | null
  onDismissAnomaly?: () => void
}

/** Spotlight window: from event time through +3 minutes. */
const SPOTLIGHT_AFTER_MS = 3 * 60_000
const SPOTLIGHT_BEFORE_MS = 15_000
const ACK_LS = 'kehai.calAck.v1'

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

function loadAcks(dayKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(ACK_LS)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as { day?: string; ids?: string[] }
    if (parsed.day !== dayKey || !Array.isArray(parsed.ids)) return new Set()
    return new Set(parsed.ids)
  } catch {
    return new Set()
  }
}

function saveAcks(dayKey: string, ids: Set<string>): void {
  try {
    localStorage.setItem(
      ACK_LS,
      JSON.stringify({ day: dayKey, ids: [...ids] }),
    )
  } catch {
    /* ignore */
  }
}

function pickSpotlight(
  events: CalendarEvent[],
  nowMs: number,
): CalendarEvent | null {
  const scored = events
    .filter((e) => e.kind === 'calendar' || e.kind === 'speech')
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
  onAck,
  itemRefs,
}: {
  e: CalendarEvent
  live: boolean
  isFocus: boolean
  done: boolean
  selected: boolean
  onSelect: (id: string) => void
  onAck: (id: string) => void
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
        {(e.previous || e.forecast || e.actual) && (
          <span className="cal-focus-meta">
            {e.previous ? `前 ${e.previous}` : ''}
            {e.forecast ? ` · 予 ${e.forecast}` : ''}
            {e.actual ? ` · 結 ${e.actual}` : ' · 結 待機'}
          </span>
        )}
      </button>
      {selected && (
        <div className="cal-focus-detail">
          <ResultFigures e={e} />
          <button
            type="button"
            className="cal-focus-ack"
            onClick={() => onAck(e.id)}
          >
            確認して一覧から外す
          </button>
        </div>
      )}
    </li>
  )
}

/**
 * Desk calendar for the NY-close trading day.
 * Click a row to expand 前回/予測/結果. Confirm hides with undo.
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
  const bounds = useMemo(() => nyDeskDayBounds(nowMs), [nowMs])
  const listRef = useRef<HTMLUListElement>(null)
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map())
  const lastFocusRef = useRef<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [acked, setAcked] = useState<Set<string>>(() =>
    loadAcks(bounds.label),
  )

  useEffect(() => {
    setAcked(loadAcks(bounds.label))
    setSelectedId(null)
  }, [bounds.label])

  const todayAll = useMemo(() => {
    return events
      .filter(
        (e) =>
          (e.kind === 'calendar' || e.kind === 'speech') &&
          e.time * 1000 >= bounds.startMs &&
          e.time * 1000 < bounds.endMs,
      )
      .sort(
        (a, b) => a.time - b.time || b.importance - a.importance,
      )
  }, [events, bounds.startMs, bounds.endMs])

  const today = useMemo(
    () => todayAll.filter((e) => !acked.has(e.id)),
    [todayAll, acked],
  )

  const ackedCount = todayAll.length - today.length

  const spotlight = useMemo(
    () => pickSpotlight(today, nowMs),
    [today, nowMs],
  )

  const focusId = useMemo(() => {
    if (selectedId && today.some((e) => e.id === selectedId)) {
      return selectedId
    }
    if (spotlight) return spotlight.id
    const next = today.find(
      (e) => e.time * 1000 + SPOTLIGHT_AFTER_MS >= nowMs,
    )
    if (next) return next.id
    return today[today.length - 1]?.id ?? null
  }, [selectedId, spotlight, today, nowMs])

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

  function ackOne(id: string) {
    setAcked((prev) => {
      const next = new Set(prev)
      next.add(id)
      saveAcks(bounds.label, next)
      return next
    })
    setSelectedId((cur) => (cur === id ? null : cur))
  }

  function restoreAcks() {
    const empty = new Set<string>()
    saveAcks(bounds.label, empty)
    setAcked(empty)
  }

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
    (selectedId && today.find((e) => e.id === selectedId)) || null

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

  const ageMin =
    fetchedAt != null
      ? Math.max(0, Math.round((nowMs / 1000 - fetchedAt) / 60))
      : null
  const sourceJa =
    source === 'investing'
      ? 'Investing結果'
      : source === 'ff-live' || source === 'dev-ff'
        ? 'FF最新'
        : source === 'live-data'
          ? 'スナップ'
          : null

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
          <p className="cal-anomaly-summary">
            {jaCauseLine(anomaly.cause.summary)}
          </p>
          {anomaly.cause.details.length > 0 && (
            <ul className="cal-anomaly-details">
              {anomaly.cause.details.map((d) => (
                <li key={d}>{jaCauseLine(d)}</li>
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
            · 終了で指標一覧に復帰
          </p>
        </div>
      </aside>
    )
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
                ? `次 ${fmtHm(nextUp.time)}`
                : `${today.length}件`}
          {' · '}
          NY引け更新
          {sourceJa ? ` · ${sourceJa}` : ''}
          {ageMin != null ? ` · ${ageMin}分前` : ''}
        </p>
        {ackedCount > 0 && (
          <button
            type="button"
            className="cal-focus-restore"
            onClick={restoreAcks}
          >
            確認済{ackedCount}件を戻す
          </button>
        )}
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
        </div>
      )}

      <ul className="cal-focus-list" ref={listRef}>
        {today.length === 0 && !loading && (
          <li className="cal-focus-empty">
            {ackedCount > 0
              ? '確認済のみ · 上の「戻す」で再表示'
              : '本日（NY引け日）の対象指標なし'}
          </li>
        )}
        {today.map((e) => {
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
                setSelectedId((cur) => (cur === id ? null : id))
              }
              onAck={ackOne}
              itemRefs={itemRefs}
            />
          )
        })}
      </ul>
    </aside>
  )
}
