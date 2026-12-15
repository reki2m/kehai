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

/** Map pairId → related currencies for click-through from the meter. */
const PAIR_BY_CCY: Record<string, PairId[]> = {
  USD: ['USDJPY', 'EURUSD'],
  EUR: ['EURJPY', 'EURUSD'],
  JPY: ['USDJPY', 'EURJPY', 'AUDJPY', 'GBPJPY'],
  AUD: ['AUDJPY'],
  GBP: ['GBPJPY'],
}

/**
 * Currency strength meter (graph) — replaces the retired Peak 1–5 board.
 * Bidirectional bars around zero; pair chips below for chart select.
 */
export function DeskStrengthPanel({
  currencies,
  pairs,
  activeId,
  onSelect,
  loading,
}: Props) {
  const maxAbs = Math.max(
    0.01,
    ...currencies.map((c) => Math.abs(c.score)),
  )

  function pickPairForCcy(ccy: string) {
    const ids = PAIR_BY_CCY[ccy] ?? []
    const ranked = pairs
      .filter((p) => ids.includes(p.pairId) && !p.error)
      .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
    const hit = ranked[0] ?? pairs.find((p) => ids.includes(p.pairId))
    if (hit) onSelect(hit.pairId)
  }

  return (
    <section className="desk-strength-meter" aria-label="通貨強弱グラフ">
      <header className="desk-picks-head">
        <h2>通貨強弱</h2>
        <p className="desk-picks-lead">
          {loading && currencies.length === 0
            ? '計測中…'
            : 'グラフ · 強→右 / 弱→左 · クリックで関連チャート'}
        </p>
      </header>

      <div className="dsm-axis" aria-hidden>
        <span>弱</span>
        <span>0</span>
        <span>強</span>
      </div>

      <ul className="dsm-bars" aria-label="通貨強弱メーター">
        {currencies.map((c) => {
          const pct = Math.min(100, (Math.abs(c.score) / maxAbs) * 100)
          const strong = c.score >= 0
          return (
            <li key={c.ccy}>
              <button
                type="button"
                className={`dsm-row${strong ? ' is-strong' : ' is-weak'}`}
                onClick={() => pickPairForCcy(c.ccy)}
                title={`${c.label} ${signed(c.score)} · 関連チャートへ`}
              >
                <span className="dsm-label">{c.label}</span>
                <span className="dsm-track">
                  <span className="dsm-zero" />
                  <span
                    className={`dsm-fill ${strong ? 'right' : 'left'}`}
                    style={{ width: `${pct}%` }}
                  />
                </span>
                <span className="dsm-score">{signed(c.score)}</span>
              </button>
            </li>
          )
        })}
      </ul>

      {currencies.length === 0 && !loading && (
        <p className="desk-picks-empty">強弱データ待ち</p>
      )}

      <p className="desk-picks-lead desk-strength-sub">銘柄（監視 · ドル円のみエントリー）</p>
      <div className="dsm-pairs" aria-label="銘柄チップ">
        {pairs.map((row) => {
          const active = activeId === row.pairId
          return (
            <button
              key={row.pairId}
              type="button"
              className={`dsm-chip${active ? ' is-active' : ''}${row.score >= 0 ? ' up' : ' down'}`}
              onClick={() => onSelect(row.pairId)}
              title={
                row.error ??
                `15分 ${signed(row.chg15, 1)}p · 60分 ${signed(row.chg60, 1)}p`
              }
            >
              <strong>{row.label}</strong>
              <span>{row.error ? '—' : signed(row.score, 1)}</span>
              {row.pairId === 'USDJPY' && <em>入</em>}
            </button>
          )
        })}
      </div>
    </section>
  )
}
