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

/** Map pairId → related currencies for click-through from the graph. */
const PAIR_BY_CCY: Record<string, PairId[]> = {
  USD: ['USDJPY', 'EURUSD'],
  EUR: ['EURJPY', 'EURUSD'],
  JPY: ['USDJPY', 'EURJPY', 'AUDJPY', 'GBPJPY'],
  AUD: ['AUDJPY'],
  GBP: ['GBPJPY'],
}

const CHART_W = 220
const CHART_H = 118
const PAD_L = 22
const PAD_R = 8
const PAD_T = 10
const PAD_B = 22

/**
 * Currency strength column graph — replaces Peak 1–5 and list-style meters.
 * Vertical bars from a zero baseline; click a column to open a related chart.
 */
export function DeskStrengthPanel({
  currencies,
  pairs,
  activeId,
  onSelect,
  loading,
}: Props) {
  const maxAbs = Math.max(
    0.35,
    ...currencies.map((c) => Math.abs(c.score)),
  )

  const plotW = CHART_W - PAD_L - PAD_R
  const plotH = CHART_H - PAD_T - PAD_B
  const midY = PAD_T + plotH / 2
  const n = Math.max(currencies.length, 1)
  const slot = plotW / n
  const barW = Math.min(22, slot * 0.58)

  function pickPairForCcy(ccy: string) {
    const ids = PAIR_BY_CCY[ccy] ?? []
    const ranked = pairs
      .filter((p) => ids.includes(p.pairId) && !p.error)
      .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
    const hit = ranked[0] ?? pairs.find((p) => ids.includes(p.pairId))
    if (hit) onSelect(hit.pairId)
  }

  const ticks = [-maxAbs, 0, maxAbs]

  return (
    <section className="desk-strength-meter" aria-label="通貨強弱グラフ">
      <header className="desk-picks-head">
        <h2>通貨強弱</h2>
        <p className="desk-picks-lead">
          {loading && currencies.length === 0
            ? '計測中…'
            : '縦棒グラフ · 上=強 / 下=弱 · 棒クリックで関連チャート'}
        </p>
      </header>

      <div className="dsm-chart-wrap">
        <svg
          className="dsm-chart"
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          role="img"
          aria-label="通貨強弱の縦棒グラフ"
        >
          {/* plot frame */}
          <rect
            className="dsm-plot"
            x={PAD_L}
            y={PAD_T}
            width={plotW}
            height={plotH}
          />
          {/* zero baseline */}
          <line
            className="dsm-zero-line"
            x1={PAD_L}
            x2={PAD_L + plotW}
            y1={midY}
            y2={midY}
          />
          {/* y ticks */}
          {ticks.map((t) => {
            const y = midY - (t / maxAbs) * (plotH / 2)
            return (
              <g key={t}>
                <line
                  className="dsm-grid"
                  x1={PAD_L}
                  x2={PAD_L + plotW}
                  y1={y}
                  y2={y}
                />
                <text className="dsm-tick" x={PAD_L - 3} y={y + 2.5} textAnchor="end">
                  {t === 0 ? '0' : signed(t, 1)}
                </text>
              </g>
            )
          })}
          <text className="dsm-axis-tag" x={PAD_L - 3} y={PAD_T + 7} textAnchor="end">
            強
          </text>
          <text
            className="dsm-axis-tag"
            x={PAD_L - 3}
            y={PAD_T + plotH - 1}
            textAnchor="end"
          >
            弱
          </text>

          {currencies.map((c, i) => {
            const cx = PAD_L + slot * i + slot / 2
            const h = (Math.abs(c.score) / maxAbs) * (plotH / 2)
            const strong = c.score >= 0
            const y = strong ? midY - h : midY
            const x = cx - barW / 2
            return (
              <g key={c.ccy} className="dsm-col">
                <title>{`${c.label} ${signed(c.score)}`}</title>
                <rect
                  className={`dsm-bar ${strong ? 'is-strong' : 'is-weak'}`}
                  x={x}
                  y={y}
                  width={barW}
                  height={Math.max(h, c.score === 0 ? 0 : 1.5)}
                  rx={1.5}
                  onClick={() => pickPairForCcy(c.ccy)}
                />
                {/* hit area */}
                <rect
                  className="dsm-hit"
                  x={PAD_L + slot * i}
                  y={PAD_T}
                  width={slot}
                  height={plotH}
                  onClick={() => pickPairForCcy(c.ccy)}
                />
                <text
                  className="dsm-col-label"
                  x={cx}
                  y={CHART_H - 6}
                  textAnchor="middle"
                >
                  {c.label}
                </text>
                <text
                  className={`dsm-col-score ${strong ? 'is-strong' : 'is-weak'}`}
                  x={cx}
                  y={strong ? y - 3 : y + h + 9}
                  textAnchor="middle"
                >
                  {signed(c.score, 1)}
                </text>
              </g>
            )
          })}
        </svg>
      </div>

      {currencies.length === 0 && !loading && (
        <p className="desk-picks-empty">強弱データ待ち</p>
      )}

      <p className="desk-picks-lead desk-strength-sub">
        銘柄（監視 · ドル円のみエントリー）
      </p>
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
