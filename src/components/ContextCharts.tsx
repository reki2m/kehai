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
  /** hero = rate-row charts; ticker = side-rail list only */
  variant?: 'hero' | 'ticker' | 'full'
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
 * Related context watch:
 *  - hero: mini-charts beside rates — only while related (active)
 *  - ticker: compact list under Peak (no charts — Peak stays clear)
 */
export function ContextCharts({
  links,
  series,
  quotes,
  loading,
  variant = 'full',
}: Props) {
  const byId = new Map(links.map((l) => [l.id, l]))
  const rows = CONTEXT_WATCH_IDS.map(
    (id) =>
      byId.get(id) ??
      stubLink(id, loading ? '監視中…' : 'データ待ち'),
  )
  const related = rows.filter((l) => l.active)
  /** Charts only while related — never dump the full watch list into the hero. */
  const chartRows = related
  const liveCount = CONTEXT_WATCH_IDS.filter((id) => {
    const q = quotes?.[id]
    return q != null && Number.isFinite(q.price)
  }).length
  const streaming = CONTEXT_WATCH_IDS.some((id) => quotes?.[id]?.streaming)

  if (variant === 'ticker') {
    return (
      <section
        className="context-charts context-charts-side context-charts-ticker"
        aria-label="関連銘柄ティック"
      >
        <div className="context-charts-head">
          <h2>関連銘柄</h2>
          <p className="context-charts-lead">
            {related.length > 0
              ? `${related.length}/${rows.length}件 関連中 · チャート表示`
              : `${rows.length}銘柄監視 · ${
                  streaming
                    ? 'ティック受信中'
                    : liveCount > 0
                      ? `ライブ ${liveCount}`
                      : '関連時のみチャート'
                }`}
          </p>
        </div>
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
                    : undefined
                }
              >
                <span className="context-ticker-name">{pair.label}</span>
                {link.active && <span className="context-badge">関連</span>}
                {q?.streaming && (
                  <span className="context-badge context-badge-live">TK</span>
                )}
                {last != null ? (
                  <span className="context-last">
                    {last.toFixed(pair.digits)}
                  </span>
                ) : (
                  <span className="context-last muted">—</span>
                )}
                {link.sample > 0 && (
                  <span
                    className={`context-corr ${link.corr >= 0 ? 'up' : 'down'}`}
                  >
                    {link.corr >= 0 ? '+' : ''}
                    {link.corr.toFixed(2)}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
        {/* Related mini-charts live only in the side rail — never above the main chart. */}
        {chartRows.length > 0 && (
          <div className="context-charts-grid context-charts-grid-side">
            {chartRows.map((link) => {
              const pair = getPair(link.id)
              const candles = series[link.id] ?? []
              const last = lastPrice(link.id, series, quotes)
              return (
                <article
                  key={link.id}
                  className={`context-chart-card${link.active ? ' is-related' : ''}`}
                >
                  <header className="context-chart-meta">
                    <h3>{pair.label}</h3>
                    {link.active && <span className="context-badge">関連</span>}
                    {last != null && (
                      <span className="context-last">
                        {last.toFixed(pair.digits)}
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
        )}
      </section>
    )
  }

  const isHero = variant === 'hero'

  return (
    <section
      className={`context-charts${isHero ? ' context-charts-hero' : ' context-charts-side'}${related.length ? ' has-active' : ''}`}
      aria-label="関連コンテキストチャート"
    >
      <div className="context-charts-head">
        <h2>関連チャート</h2>
        <p className="context-charts-lead">
          {related.length > 0
            ? `${related.length}/${rows.length}件 関連中 · チャート表示`
            : loading
              ? '監視中…'
              : `${rows.length}銘柄監視 · 関連時のみチャート`}
        </p>
      </div>

      {!isHero && (
        <ul className="context-ticker" aria-label="監視銘柄">
          {rows.map((link) => {
            const pair = getPair(link.id)
            const last = lastPrice(link.id, series, quotes)
            const q = quotes?.[link.id]
            return (
              <li
                key={link.id}
                className={`context-ticker-item${link.active ? ' is-related' : ''}${q?.streaming ? ' is-live' : ''}`}
              >
                <span className="context-ticker-name">{pair.label}</span>
                {link.active && <span className="context-badge">関連</span>}
                {last != null ? (
                  <span className="context-last">
                    {last.toFixed(pair.digits)}
                  </span>
                ) : (
                  <span className="context-last muted">—</span>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {chartRows.length > 0 && (
        <div className="context-charts-grid">
          {chartRows.map((link) => {
            const pair = getPair(link.id)
            const candles = series[link.id] ?? []
            const last = lastPrice(link.id, series, quotes)
            return (
              <article
                key={link.id}
                className={`context-chart-card${link.active ? ' is-related' : ''}`}
              >
                <header className="context-chart-meta">
                  <h3>{pair.label}</h3>
                  {link.active && <span className="context-badge">関連</span>}
                  {last != null && (
                    <span className="context-last">
                      {last.toFixed(pair.digits)}
                    </span>
                  )}
                  {link.sample > 0 && (
                    <span
                      className={`context-corr ${link.corr >= 0 ? 'up' : 'down'}`}
                    >
                      {link.corr >= 0 ? '+' : ''}
                      {link.corr.toFixed(2)}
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
      )}
      {!isHero && chartRows.length === 0 && (
        <p className="context-charts-empty">
          {loading ? '監視中…' : 'いま関連なし · チャート非表示'}
        </p>
      )}
    </section>
  )
}
