import type { DeskPickRow } from '../lib/deskCore'
import { getPair, type PairId } from '../lib/pairs'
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

function fmt(pairId: PairId, n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toFixed(getPair(pairId).digits)
}

/**
 * Retired Peak research board for the five desk FX pairs.
 * Live alerts are off — lab Donchian USDJPY is the shipped strategy.
 */
export function DeskPicksPanel({
  rows,
  bestId,
  activeId,
  onSelect,
  loading,
}: Props) {
  return (
    <section className="desk-picks" aria-label="旧Peak研究板（通知オフ）">
      <div className="desk-picks-head">
        <h2>5銘柄 · 旧Peak（通知オフ）</h2>
        <p className="desk-picks-lead">
          {loading && rows.length === 0
            ? 'スキャン中…'
            : `研究残置 · ライブ通知なし · 基準SL/TP ${SIMPLE.slPips}/${SIMPLE.tpPips}`}
        </p>
      </div>
      <ol className="desk-picks-list">
        {rows.map((row, i) => {
          const recommended = bestId === row.pairId
          const active = activeId === row.pairId
          const isGo = row.action === 'BUY' || row.action === 'SELL'
          return (
            <li key={row.pairId}>
              <button
                type="button"
                className={`desk-pick-row${active ? ' is-active' : ''}${recommended ? ' is-best' : ''}${row.error ? ' is-error' : ''}${isGo ? ' is-go' : ''}`}
                onClick={() => onSelect(row.pairId)}
                title={row.error ?? row.reason}
              >
                <span className="desk-pick-rank">{i + 1}</span>
                <span className="desk-pick-name">
                  {row.label}
                  {recommended && <em className="desk-pick-badge">推奨</em>}
                  {active && <em className="desk-pick-badge on">表示</em>}
                </span>
                <span className={`desk-pick-action ${actionClass(row.action)}`}>
                  {row.labelAction}
                </span>
                <span className="desk-pick-score" title={row.error ?? row.reason}>
                  {row.error
                    ? '—'
                    : `SL${row.slPips}/TP${row.tpPips} · ATR${row.atrPips > 0 ? row.atrPips.toFixed(0) : '—'}`}
                </span>
                {isGo && !row.error && (
                  <span className="desk-pick-levels">
                    建値 {fmt(row.pairId, row.entryPrice ?? row.mid)}
                    {' · '}
                    利確 {fmt(row.pairId, row.takeProfitPrice)}(+{row.tpPips}p)
                    {' · '}
                    損切 {fmt(row.pairId, row.stopPrice)}(−{row.slPips}p)
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ol>
      {rows.length === 0 && !loading && (
        <p className="desk-picks-empty">デスク銘柄データ待ち</p>
      )}
    </section>
  )
}
