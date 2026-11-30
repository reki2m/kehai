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

/** Related markets — always list watch set; highlight when correlated. */
export function ContextCharts({ links, series, loading }: Props) {
  const byId = new Map(links.map((l) => [l.id, l]))
  const rows = CONTEXT_WATCH_IDS.map(
    (id) =>
      byId.get(id) ??
      stubLink(id, loading ? '監視中…' : 'データ待ち'),
  )
  const related = rows.filter((l) => l.active).length

  return (
    <section
      className={`context-charts context-charts-side${related ? ' has-active' : ''}`}
      aria-label="関連コンテキストチャート"
    >
      <div className="context-charts-head">
        <h2>関連銘柄</h2>
        <p className="context-charts-lead">
          {related > 0
            ? `${related}/${rows.length}件 関連中 · 監視のみ`
            : `${rows.length}銘柄監視 · 原油・日経・ダウ・VIX・DXY・米10年・金`}
        </p>
      </div>
      {loading && rows.every((r) => (series[r.id]?.length ?? 0) < 5) && (
        <p className="context-charts-empty">監視中…</p>
      )}
      <div className="context-charts-grid">
        {rows.map((link) => {
          const pair = getPair(link.id)
          const candles = series[link.id] ?? []
          const last = candles[candles.length - 1]?.close
          return (
            <article
              key={link.id}
              className={`context-chart-card${link.active ? ' is-related' : ''}`}
            >
              <header className="context-chart-meta">
                <h3>{pair.label}</h3>
                {link.active && (
                  <span className="context-badge">関連</span>
                )}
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
                {link.sample > 0 && (
                  <span
                    className={`context-chg ${link.changePct >= 0 ? 'up' : 'down'}`}
                  >
                    {link.changePct >= 0 ? '+' : ''}
                    {link.changePct.toFixed(2)}%
                  </span>
                )}
              </header>
              <p className="context-reason">{link.reason}</p>
              {candles.length >= 20 ? (
                <MiniPriceChart candles={candles} pair={pair} />
              ) : (
                <p className="context-charts-empty">
                  {loading ? '足読み込み…' : '足不足'}
                </p>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
