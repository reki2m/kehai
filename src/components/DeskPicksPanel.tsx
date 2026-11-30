import type { DeskPickRow } from '../lib/deskCore'
import type { PairId } from '../lib/pairs'
import { SIMPLE } from '../lib/simpleSignal'

interface Props {
  rows: DeskPickRow[]
  bestId: PairId | null
  activeId: PairId
  onSelect: (id: PairId) => void
  loading?: boolean
}

function actionClass(action: DeskPickRow['action']): string {
  if (action === 'BUY' || action === 'READY_BUY') return 'buy'
  if (action === 'SELL' || action === 'READY_SELL') return 'sell'
  return 'wait'
}

/**
 * Advisory rank for the four desk FX pairs.
 * Operator switches the chart manually from this board.
 */
export function DeskPicksPanel({
  rows,
  bestId,
  activeId,
  onSelect,
  loading,
}: Props) {
  return (
    <section className="desk-picks" aria-label="4銘柄 Peak 推奨">
      <div className="desk-picks-head">
        <h2>4銘柄 · Peak推奨</h2>
        <p className="desk-picks-lead">
          {loading && rows.length === 0
            ? 'スキャン中…'
            : `ATR≥${SIMPLE.minAtrPips} · 同一フィルター · タップでチャート切替`}
        </p>
      </div>
      <ol className="desk-picks-list">
        {rows.map((row, i) => {
          const recommended = bestId === row.pairId
          const active = activeId === row.pairId
          return (
            <li key={row.pairId}>
              <button
                type="button"
                className={`desk-pick-row${active ? ' is-active' : ''}${recommended ? ' is-best' : ''}${row.error ? ' is-error' : ''}`}
                onClick={() => onSelect(row.pairId)}
                title={row.error ?? row.reason}
              >
                <span className="desk-pick-rank">{i + 1}</span>
                <span className="desk-pick-name">
                  {row.label}
                  {recommended && (
                    <em className="desk-pick-badge">推奨</em>
                  )}
                  {active && <em className="desk-pick-badge on">表示中</em>}
                </span>
                <span
                  className={`desk-pick-action ${actionClass(row.action)}`}
                >
                  {row.labelAction}
                </span>
                <span className="desk-pick-meta">
                  <span>
                    進捗{row.progressPct}
                    {row.progressSide ? `%${row.progressSide === 'BUY' ? '買' : '売'}` : '%'}
                  </span>
                  <span>
                    ATR {row.atrPips > 0 ? row.atrPips.toFixed(1) : '—'}
                  </span>
                  <span className="desk-pick-score">
                    {row.error ? '—' : row.pickScore.toFixed(0)}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {rows.length === 0 && !loading && (
        <p className="desk-picks-empty">4銘柄データ待ち</p>
      )}
    </section>
  )
}
