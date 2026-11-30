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
    mover: false,
    changePct: 0,
    movePct: 0,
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

function ChartCard({
  link,
  series,
  quotes,
  kind,
}: {
  link: ContextLink
  series: Partial<Record<PairId, Candle[]>>
  quotes?: Partial<Record<PairId, ContextQuote>>
  kind: 'related' | 'mover'
}) {
  const pair = getPair(link.id)
  const candles = series[link.id] ?? []
  const last = lastPrice(link.id, series, quotes)
  const isMover = kind === 'mover'
  return (
    <article
      className={`context-chart-card ${isMover ? 'is-mover' : 'is-related'}`}
      title={link.reason}
    >
      <header className="context-chart-meta">
        <h3>{pair.label}</h3>
        <span className={`context-badge${isMover ? ' is-mover' : ''}`}>
          {isMover ? '変動' : '関連'}
        </span>
        {isMover && link.movePct > 0 && (
          <span className="context-chg is-mover">
            {link.movePct.toFixed(2)}%
          </span>
        )}
        {last != null && (
          <span className="context-last">{last.toFixed(pair.digits)}</span>
        )}
      </header>
      {candles.length >= 20 ? (
        <MiniPriceChart candles={candles} pair={pair} />
      ) : (
        <p className="context-charts-empty">足不足</p>
      )}
    </article>
  )
}

/**
 * Right-rail related + mover watch: ticker always,
 * mini-charts while related (corr) or big movers (no overlap).
 */
export function ContextCharts({
  links,
  series,
  quotes,
  loading,
}: Props) {
  const byId = new Map(links.map((l) => [l.id, l]))
  const rows = CONTEXT_WATCH_IDS.map(
    (id) =>
      byId.get(id) ??
      stubLink(id, loading ? '監視中…' : 'データ待ち'),
  )
  const related = rows.filter((l) => l.active)
  const movers = rows.filter((l) => l.mover && !l.active)
  const shown = related.length + movers.length
  const liveCount = CONTEXT_WATCH_IDS.filter((id) => {
    const q = quotes?.[id]
    return q != null && Number.isFinite(q.price)
  }).length
  const streaming = CONTEXT_WATCH_IDS.some((id) => quotes?.[id]?.streaming)

  return (
    <section
      className="context-charts context-charts-side context-charts-rail"
      aria-label="関連・変動チャート"
    >
      <div className="context-charts-head">
        <h2>関連チャート</h2>
        <p className="context-charts-lead">
          {shown > 0
            ? [
                related.length > 0 ? `関連${related.length}` : null,
                movers.length > 0 ? `変動${movers.length}` : null,
              ]
                .filter(Boolean)
                .join(' · ') + ` / ${rows.length}`
            : `${rows.length}銘柄監視 · ${
                streaming
                  ? 'ティック受信中'
                  : liveCount > 0
                    ? `ライブ ${liveCount}`
                    : loading
                      ? '監視中…'
                      : '関連・変動時のみチャート'
              }`}
        </p>
      </div>

      {shown > 0 ? (
        <div className="context-charts-grid context-charts-grid-rail">
          {related.map((link) => (
            <ChartCard
              key={`rel-${link.id}`}
              link={link}
              series={series}
              quotes={quotes}
              kind="related"
            />
          ))}
          {movers.map((link) => (
            <ChartCard
              key={`mov-${link.id}`}
              link={link}
              series={series}
              quotes={quotes}
              kind="mover"
            />
          ))}
        </div>
      ) : (
        <p className="context-charts-empty">
          いま関連・変動なし · チャート待機
        </p>
      )}

      <ul className="context-ticker" aria-label="監視銘柄">
        {rows.map((link) => {
          const pair = getPair(link.id)
          const last = lastPrice(link.id, series, quotes)
          const q = quotes?.[link.id]
          return (
            <li
              key={link.id}
              className={`context-ticker-item${link.active ? ' is-related' : ''}${link.mover ? ' is-mover' : ''}${q?.streaming ? ' is-live' : ''}`}
              title={
                q
                  ? `${q.source}${q.streaming ? ' · WS' : ''}${link.reason ? ` · ${link.reason}` : ''}`
                  : link.reason || undefined
              }
            >
              <span className="context-ticker-name">{pair.label}</span>
              {link.active && <span className="context-badge">関連</span>}
              {!link.active && link.mover && (
                <span className="context-badge is-mover">変動</span>
              )}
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
    </section>
  )
}
