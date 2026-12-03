import { useMemo, useState } from 'react'
import {
  scoreHeadlineImportance,
  summarizeHeadline,
  type Headline,
  type Importance,
} from '../lib/newsFeed'
import { sourceLabelJa, translateHeadline } from '../lib/jaHeadline'
import { pinDeskHeadlines } from '../lib/xFeed'

interface Props {
  headlines: Headline[]
  loading?: boolean
  error?: string | null
  nowMs?: number
}

function fmtTime(ts: number) {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ts * 1000))
}

function fmtDay(ts: number) {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
  }).format(new Date(ts * 1000))
}

function cleanTitle(title: string): string {
  return translateHeadline(
    title
      .replace(/^Reuters ·\s*/i, '')
      .replace(/\s*[-–—]\s*Reuters\s*$/i, '')
      .replace(/\s*\|\s*ロイター\s*$/i, '')
      .trim(),
  )
}

/** Always re-score — ignore stale snapshot importance. */
function impOf(h: Headline): Importance {
  return scoreHeadlineImportance(h.title)
}

function impClass(n: Importance): string {
  if (n >= 4) return 'imp-hi'
  if (n >= 3) return 'imp-mid'
  return 'imp-lo'
}

function impLabel(n: Importance): string {
  if (n >= 5) return '最重要'
  if (n >= 4) return '重要'
  if (n >= 3) return '中'
  return '低'
}

/**
 * Slim left rail: latest headlines with strict importance colors.
 * Click expands an on-desk summary (no external navigation).
 */
export function LatestNewsBox({ headlines, loading, error, nowMs }: Props) {
  const [openId, setOpenId] = useState<string | null>(null)
  const items = useMemo(() => {
    const cutoff = (nowMs ?? Date.now()) / 1000 - 36 * 3600
    return pinDeskHeadlines(headlines.filter((h) => h.time >= cutoff)).slice(0, 18)
  }, [headlines, nowMs])

  return (
    <aside className="latest-news-box" aria-label="最新ニュース">
      <div className="latest-news-head">
        <h2>最新ニュース</h2>
        <p className="latest-news-lead">
          要人・速報・通信社は日本語 · 指標の結果は右の本日の指標
        </p>
      </div>

      {loading && <p className="latest-news-status">読み込み中…</p>}
      {error && <p className="latest-news-status err">{error}</p>}

      <ul className="latest-news-list">
        {items.map((h) => {
          const n = impOf(h)
          const open = openId === h.id
          const title = cleanTitle(h.title)
          return (
            <li
              key={h.id}
              className={`latest-news-item ${impClass(n)}${open ? ' is-open' : ''}${
                h.source?.startsWith('X') ? ' is-x' : ''
              }`}
            >
              <button
                type="button"
                className="latest-news-row"
                onClick={() => setOpenId(open ? null : h.id)}
                aria-expanded={open}
              >
                <span className="latest-news-title">{title}</span>
                <span className="latest-news-sub">
                  <span className={`latest-news-imp ${impClass(n)}`}>
                    {impLabel(n)}
                  </span>
                  <span className="latest-news-time">
                    <span className="latest-news-day">{fmtDay(h.time)}</span>
                    <span className="latest-news-hm">{fmtTime(h.time)}</span>
                  </span>
                </span>
              </button>
              {open && (
                <div className="latest-news-detail">
                  <p className="latest-news-body">
                    {summarizeHeadline({
                      title: h.title,
                      summary: h.summary,
                      source: h.source,
                    })}
                  </p>
                  <div className="latest-news-meta">
                    <span>{sourceLabelJa(h.source)}</span>
                    <span>重要度 {n}/5</span>
                  </div>
                </div>
              )}
            </li>
          )
        })}
        {!loading && items.length === 0 && (
          <li className="latest-news-empty">直近のヘッドラインなし</li>
        )}
      </ul>
    </aside>
  )
}
