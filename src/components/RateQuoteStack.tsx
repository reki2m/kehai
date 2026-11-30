/**
 * Bid (売値) above Ask (買値) — always a single vertical column.
 * Inline flex styles are the source of truth so layout CSS cannot flip them side-by-side.
 */
interface Props {
  bid: string
  ask: string
  openLabel?: string | null
  openPips?: number | null
  /** Quote age in seconds (shown under the rates). */
  ageSec?: number | null
  /** Optional JST clock under the rates (HH:MM:SS). */
  clockJst?: string | null
}

export function RateQuoteStack({
  bid,
  ask,
  openLabel,
  openPips,
  ageSec,
  clockJst,
}: Props) {
  const ageLabel =
    ageSec != null && Number.isFinite(ageSec)
      ? `${Math.max(0, Math.round(ageSec))}秒`
      : null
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
      {(ageLabel != null || clockJst) && (
        <div
          className="rq-row rq-age"
          style={{ display: 'block', width: '100%', maxWidth: '100%' }}
          title="レート時刻（JST）と経過秒"
        >
          <div className="rq-age-line">
            {clockJst ? <span className="rq-clock">{clockJst}</span> : null}
            {ageLabel ? <span className="rq-age-sec">{ageLabel}</span> : null}
          </div>
        </div>
      )}
    </div>
  )
}
