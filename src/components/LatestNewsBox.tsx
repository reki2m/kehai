import { useMemo, useState } from 'react'
import {
  scoreHeadlineImportance,
  type Headline,
  type Importance,
} from '../lib/newsFeed'

interface Props {
  headlines: Headline[]
  loading?: boolean
  error?: string | null
  nowMs?: number
}

function fmt(ts: number) {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    month: 'numeric',
    day: 'numeric',
    hour12: false,
  }).format(new Date(ts * 1000))
}

function cleanTitle(title: string): string {
  return title
    .replace(/^Reuters ·\s*/i, '')
    .replace(/\s*[-–—]\s*Reuters\s*$/i, '')
    .replace(/\s*\|\s*ロイター\s*$/i, '')
    .trim()
}

function impOf(h: Headline): Importance {
  return h.importance ?? scoreHeadlineImportance(h.title)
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
 * Slim left rail: latest headlines colored by importance.
 * Click a row to expand summary / open source.
 */
export function LatestNewsBox({ headlines, loading, error, nowMs }: Props) {
  const [openId, setOpenId] = useState<string | null>(null)
  const items = useMemo(() => {
    const cutoff = (nowMs ?? Date.now()) / 1000 - 36 * 3600
    return [...headlines]
      .filter((h) => h.time >= cutoff)
      .sort(
        (a, b) =>
          impOf(b) - impOf(a) || b.time - a.time,
      )
      .slice(0, 18)
  }, [headlines, nowMs])

  return (
    <aside className="latest-news-box" aria-label="最新ニュース">
      <div className="latest-news-head">
        <h2>最新ニュース</h2>
        <p className="latest-news-lead">重要度色分け · クリックで内容</p>
      </div>

      {loading && <p className="latest-news-status">読み込み中…</p>}
      {error && <p className="latest-news-status err">{error}</p>}

      <ul className="latest-news-list">
        {items.map((h) => {
          const n = impOf(h)
          const open = openId === h.id
          const title = cleanTitle(h.title)
          return (
            <li key={h.id} className={`latest-news-item ${impClass(n)}${open ? ' is-open' : ''}`}>
              <button
                type="button"
                className="latest-news-row"
                onClick={() => setOpenId(open ? null : h.id)}
                aria-expanded={open}
              >
                <span className="latest-news-imp">{impLabel(n)}</span>
                <span className="latest-news-time">{fmt(h.time)}</span>
                <span className="latest-news-title">{title}</span>
              </button>
              {open && (
                <div className="latest-news-detail">
                  <p className="latest-news-body">
                    {h.summary?.trim() ||
                      '要約なし。元記事を開いて全文を確認してください。'}
                  </p>
                  <div className="latest-news-meta">
                    <span>{h.source ?? 'News'}</span>
                    <span>重要度 {n}/5</span>
                  </div>
                  {h.link && (
                    <a
                      className="latest-news-link"
                      href={h.link}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      元記事を開く
                    </a>
                  )}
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
