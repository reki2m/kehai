import { MiniPriceChart } from './MiniPriceChart'
import { getPair, type PairId } from '../lib/pairs'
import type { Candle } from '../lib/marketData'
import {
  CONTEXT_WATCH_IDS,
  type ContextLink,
} from '../lib/contextWatch'

interface Props {
  links: ContextLink[]
  series: Partial<Record<PairId, Candle[]>>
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

/**
 * Watch strip always visible; mini-charts only for related (active) names.
 * Must not cover the Peak waiting board — keep compact when idle.
 */
export function ContextCharts({ links, series, loading }: Props) {
  const byId = new Map(links.map((l) => [l.id, l]))
  const rows = CONTEXT_WATCH_IDS.map(
    (id) =>
      byId.get(id) ??
      stubLink(id, loading ? '監視中…' : 'データ待ち'),
  )
  const related = rows.filter((l) => l.active)

  return (
    <section
      className={`context-charts context-charts-side${related.length ? ' has-active' : ''}`}
      aria-label="関連コンテキストチャート"
    >
      <div className="context-charts-head">
        <h2>関連銘柄</h2>
        <p className="context-charts-lead">
          {related.length > 0
            ? `${related.length}/${rows.length}件 関連中 · 監視のみ`
            : `${rows.length}銘柄監視 · 関連時のみチャート`}
        </p>
      </div>

      <ul className="context-ticker" aria-label="監視銘柄">
        {rows.map((link) => {
          const pair = getPair(link.id)
          const candles = series[link.id] ?? []
          const last = candles[candles.length - 1]?.close
          return (
            <li
              key={link.id}
              className={`context-ticker-item${link.active ? ' is-related' : ''}`}
            >
              <span className="context-ticker-name">{pair.label}</span>
              {link.active && <span className="context-badge">関連</span>}
              {last != null ? (
                <span className="context-last">{last.toFixed(pair.digits)}</span>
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

      {related.length === 0 && (
        <p className="context-charts-empty">
          {loading ? '監視中…' : 'いま関連なし · Peakボード優先'}
        </p>
      )}

      {related.length > 0 && (
        <div className="context-charts-grid">
          {related.map((link) => {
            const pair = getPair(link.id)
            const candles = series[link.id] ?? []
            const last = candles[candles.length - 1]?.close
            return (
              <article key={link.id} className="context-chart-card is-related">
                <header className="context-chart-meta">
                  <h3>{pair.label}</h3>
                  <span className="context-badge">関連</span>
                  {last != null && (
                    <span className="context-last">
                      {last.toFixed(pair.digits)}
                    </span>
                  )}
                  <span
                    className={`context-corr ${link.corr >= 0 ? 'up' : 'down'}`}
                  >
                    {link.corr >= 0 ? '+' : ''}
                    {link.corr.toFixed(2)}
                  </span>
                  <span
                    className={`context-chg ${link.changePct >= 0 ? 'up' : 'down'}`}
                  >
                    {link.changePct >= 0 ? '+' : ''}
                    {link.changePct.toFixed(2)}%
                  </span>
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
