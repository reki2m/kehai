import { useEffect, useState } from 'react'
import { MiniPriceChart } from './MiniPriceChart'
import { getPair, type PairId } from '../lib/pairs'
import type { Candle } from '../lib/marketData'
import {
  CONTEXT_WATCH_IDS,
  type ContextLink,
} from '../lib/contextWatch'
import type { ContextQuote } from '../hooks/useContextQuotes'

interface Props {
  links: ContextLink[]
  series: Partial<Record<PairId, Candle[]>>
  quotes?: Partial<Record<PairId, ContextQuote>>
  loading?: boolean
}

function stubLink(id: PairId, reason: string): ContextLink {
  return {
    id,
    label: getPair(id).label,
    corr: 0,
    absCorr: 0,
    active: false,
    changePct: 0,
    usdjpyPips: 0,
    reason,
    sample: 0,
  }
}

function lastPrice(
  id: PairId,
  series: Partial<Record<PairId, Candle[]>>,
  quotes?: Partial<Record<PairId, ContextQuote>>,
): number | null {
  const q = quotes?.[id]?.price
  if (q != null && Number.isFinite(q)) return q
  const candles = series[id] ?? []
  const c = candles[candles.length - 1]?.close
  return c != null && Number.isFinite(c) ? c : null
}

/**
 * Right-rail related watch: ticker always, mini-charts only while related.
 * Lives beside the main chart — never above it.
 */
export function ContextCharts({
  links,
  series,
  quotes,
  loading,
}: Props) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const byId = new Map(links.map((l) => [l.id, l]))
  const rows = CONTEXT_WATCH_IDS.map(
    (id) =>
      byId.get(id) ??
      stubLink(id, loading ? '監視中…' : 'データ待ち'),
  )
  const related = rows.filter((l) => l.active)
  const liveCount = CONTEXT_WATCH_IDS.filter((id) => {
    const q = quotes?.[id]
    return q != null && Number.isFinite(q.price)
  }).length
  const streaming = CONTEXT_WATCH_IDS.some((id) => quotes?.[id]?.streaming)

  return (
    <section
      className="context-charts context-charts-side context-charts-rail"
      aria-label="関連チャート"
    >
      <div className="context-charts-head">
        <h2>関連チャート</h2>
        <p className="context-charts-lead">
          {related.length > 0
            ? `${related.length}/${rows.length}件 関連中`
            : `${rows.length}銘柄監視 · ${
                streaming
                  ? 'ティック受信中'
                  : liveCount > 0
                    ? `ライブ ${liveCount}`
                    : loading
                      ? '監視中…'
                      : '関連時のみチャート'
              }`}
        </p>
      </div>

      {related.length > 0 ? (
        <div className="context-charts-grid context-charts-grid-rail">
          {related.map((link) => {
            const pair = getPair(link.id)
            const candles = series[link.id] ?? []
            const last = lastPrice(link.id, series, quotes)
            return (
              <article
                key={link.id}
                className="context-chart-card is-related"
              >
                <header className="context-chart-meta">
                  <h3>{pair.label}</h3>
                  <span className="context-badge">関連</span>
                  {last != null && (
                    <span className="context-last">
                      {last.toFixed(pair.digits)}
                      {quotes?.[link.id]?.at != null && (
                        <em className="context-age">
                          {Math.max(
                            0,
                            Math.round(nowMs / 1000 - quotes[link.id]!.at),
                          )}
                          秒
                        </em>
                      )}
                    </span>
                  )}
                </header>
                {candles.length >= 20 ? (
                  <MiniPriceChart candles={candles} pair={pair} />
                ) : (
                  <p className="context-charts-empty">足不足</p>
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <p className="context-charts-empty">いま関連なし · チャート待機</p>
      )}

      <ul className="context-ticker" aria-label="監視銘柄">
        {rows.map((link) => {
          const pair = getPair(link.id)
          const last = lastPrice(link.id, series, quotes)
          const q = quotes?.[link.id]
          return (
            <li
              key={link.id}
              className={`context-ticker-item${link.active ? ' is-related' : ''}${q?.streaming ? ' is-live' : ''}`}
              title={
                q
                  ? `${q.source}${q.streaming ? ' · WS' : ''}`
                  : link.reason || undefined
              }
            >
              <span className="context-ticker-name">{pair.label}</span>
              {link.active && <span className="context-badge">関連</span>}
              {last != null ? (
                <span className="context-last">
                  {last.toFixed(pair.digits)}
                  {q?.at != null && (
                    <em className="context-age">
                      {Math.max(0, Math.round(nowMs / 1000 - q.at))}秒
                    </em>
                  )}
                </span>
              ) : (
                <span className="context-last muted">—</span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
