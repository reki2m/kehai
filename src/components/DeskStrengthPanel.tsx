import type {
  DeskCurrencyStrength,
  DeskPairStrength,
} from '../lib/deskStrength'
import type { PairId } from '../lib/pairs'

interface Props {
  currencies: DeskCurrencyStrength[]
  pairs: DeskPairStrength[]
  activeId: PairId
  onSelect: (id: PairId) => void
  loading?: boolean
}

function signed(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return '—'
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}`
}

/**
 * Replaces retired Peak 1–5 board: currency strength + pair momentum.
 * Chart select only — live entry stays USDJPY Donchian.
 */
export function DeskStrengthPanel({
  currencies,
  pairs,
  activeId,
  onSelect,
  loading,
}: Props) {
  return (
    <section className="desk-picks desk-strength" aria-label="通貨強弱">
      <div className="desk-picks-head">
        <h2>通貨強弱</h2>
        <p className="desk-picks-lead">
          {loading && currencies.length === 0
            ? '計測中…'
            : '強→弱 · ライブエントリーはドル円ドンチャンのみ · 他は監視'}
        </p>
      </div>

      <ol className="desk-picks-list desk-ccy-list" aria-label="通貨ランキング">
        {currencies.map((c, i) => (
          <li key={c.ccy}>
            <div
              className={`desk-pick-row desk-ccy-row${c.score > 0.15 ? ' is-best' : ''}${c.score < -0.15 ? ' is-error' : ''}`}
            >
              <span className="desk-pick-rank">{i + 1}</span>
              <span className="desk-pick-name">{c.label}</span>
              <span
                className={`desk-pick-action ${c.score >= 0 ? 'buy' : 'sell'}`}
              >
                {c.score >= 0 ? '強い' : '弱い'}
              </span>
              <span className="desk-pick-score">{signed(c.score)}</span>
            </div>
          </li>
        ))}
      </ol>

      <p className="desk-picks-lead desk-strength-sub">銘柄モメンタム（クリックでチャート）</p>
      <ol className="desk-picks-list" aria-label="銘柄モメンタム">
        {pairs.map((row, i) => {
          const active = activeId === row.pairId
          return (
            <li key={row.pairId}>
              <button
                type="button"
                className={`desk-pick-row${active ? ' is-active' : ''}${row.error ? ' is-error' : ''}`}
                onClick={() => onSelect(row.pairId)}
                title={row.error ?? `15分 ${signed(row.chg15, 1)}p · 60分 ${signed(row.chg60, 1)}p`}
              >
                <span className="desk-pick-rank">{i + 1}</span>
                <span className="desk-pick-name">
                  {row.label}
                  {active && <em className="desk-pick-badge on">表示</em>}
                  {row.pairId === 'USDJPY' && (
                    <em className="desk-pick-badge">エントリー</em>
                  )}
                </span>
                <span
                  className={`desk-pick-action ${row.score >= 0 ? 'buy' : 'sell'}`}
                >
                  {row.error ? '—' : row.score >= 0 ? '上昇' : '下落'}
                </span>
                <span className="desk-pick-score">
                  {row.error
                    ? row.error
                    : `${signed(row.score)} · ATR${row.atrPips > 0 ? row.atrPips.toFixed(0) : '—'}`}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {pairs.length === 0 && !loading && (
        <p className="desk-picks-empty">デスク銘柄データ待ち</p>
      )}
    </section>
  )
}
