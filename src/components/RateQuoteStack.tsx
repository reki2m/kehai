/**
 * Bid (売値) above Ask (買値) — always a single vertical column.
 * Inline flex styles are the source of truth so layout CSS cannot flip them side-by-side.
 */
interface Props {
  bid: string
  ask: string
  openLabel?: string | null
  openPips?: number | null
  /**
   * Seconds elapsed inside the current candle (0 … barSeconds-1).
   * For 1m this is a live 0–59 count under the rates.
   */
  barElapsedSec?: number | null
  /** Candle length in seconds (60 for 1m, 300 for 5m). */
  barSeconds?: number | null
}

export function RateQuoteStack({
  bid,
  ask,
  openLabel,
  openPips,
  barElapsedSec,
  barSeconds,
}: Props) {
  const showBar =
    barElapsedSec != null &&
    barSeconds != null &&
    barSeconds > 0 &&
    Number.isFinite(barElapsedSec)
  const elapsed = showBar
    ? Math.max(0, Math.min(barSeconds! - 1, Math.floor(barElapsedSec!)))
    : 0
  const remain = showBar ? Math.max(0, barSeconds! - elapsed) : 0

  return (
    <div
      className="rq-stack"
      aria-label="売値の上・買値の下"
      style={{
        display: 'flex',
        flexDirection: 'column',
        flexWrap: 'nowrap',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        gap: '0.22rem',
        width: '100%',
        maxWidth: '100%',
      }}
    >
      <div
        className="rq-row rq-bid"
        style={{ display: 'block', width: '100%', maxWidth: '100%' }}
      >
        <div className="rq-label">売値</div>
        <div className="rq-price rq-bid-price">{bid}</div>
      </div>
      <div
        className="rq-row rq-ask"
        style={{ display: 'block', width: '100%', maxWidth: '100%' }}
      >
        <div className="rq-label">買値</div>
        <div className="rq-price rq-ask-price">{ask}</div>
      </div>
      {openLabel != null && openPips != null && (
        <div
          className={`rq-row rq-open ${openPips >= 0 ? 'up' : 'down'}`}
          style={{ display: 'block', width: '100%', maxWidth: '100%' }}
        >
          <div className="rq-label">建玉 {openLabel}</div>
          <div className="rq-price rq-open-price">
            {openPips >= 0 ? '+' : ''}
            {openPips.toFixed(1)}p
          </div>
        </div>
      )}
      {showBar && (
        <div
          className="rq-row rq-bar-sec"
          style={{ display: 'block', width: '100%', maxWidth: '100%' }}
          title={`いまの足の経過秒（全${barSeconds}秒）`}
        >
          <div className="rq-label">足カウント</div>
          <div className="rq-bar-sec-line">
            <strong>
              {elapsed}
              <span className="rq-bar-sec-total">/{barSeconds}秒</span>
            </strong>
            <em>残{remain}秒</em>
          </div>
          <div
            className="rq-bar-sec-track"
            aria-hidden
          >
            <i
              style={{
                width: `${Math.min(100, (elapsed / barSeconds!) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
