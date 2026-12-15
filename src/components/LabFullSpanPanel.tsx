import {
  USDJPY_FULL_SPAN_PRIOR,
  fullSpanSeasonalTighten,
  fullSpanSummaryLine,
} from '../lib/labFullSpanPrior'

function signed(n: number): string {
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}`
}

function jstMonthNow(nowMs = Date.now()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
  }).formatToParts(new Date(nowMs))
  const m = parts.find((p) => p.type === 'month')?.value
  return m ? Number(m) : 1
}

/** Visible 2020–26 lock audit + how soft learn uses it. */
export function LabFullSpanPanel({ nowMs = Date.now() }: { nowMs?: number }) {
  const p = USDJPY_FULL_SPAN_PRIOR
  const s = p.summary
  const cal = jstMonthNow(nowMs)
  const seasonal = fullSpanSeasonalTighten(cal)
  const maxAbs = Math.max(
    ...p.yearly.map((y) => Math.abs(y.meanMonthNet)),
    1,
  )

  return (
    <div className="lab-fullspan" aria-label="2020から2026の検証学習">
      <p className="lab-note">{fullSpanSummaryLine()}</p>
      <p className="lab-note">
        学習反映中 · ロック核は不変 · 季節弱月{' '}
        {p.defendHints.seasonalTightenMonths.join('·')}月
        {seasonal
          ? ` · 今月(${cal}月)は守勢寄り（日次上限を先に締める）`
          : ` · 今月(${cal}月)は通常帯`}
      </p>
      <div className="lab-fullspan-years" aria-label="年次月平均">
        {p.yearly.map((y) => (
          <div
            key={y.year}
            className={y.meanMonthNet >= 0 ? 'up' : 'down'}
            title={`${y.year}: 月次平均 ${signed(y.meanMonthNet)}p · 勝月 ${y.posMonthPct}% · ネット ${signed(y.net)}p / ${y.n}本`}
            style={{
              ['--h' as string]: `${Math.round(
                (Math.abs(y.meanMonthNet) / maxAbs) * 100,
              )}%`,
            }}
          >
            <span>{String(y.year).slice(2)}</span>
            <i aria-hidden />
            <em>{signed(y.meanMonthNet)}</em>
          </div>
        ))}
      </div>
      <p className="lab-note">
        2020–24 月次{signed(p.trainLike2020_2024.meanMonthNet)}p · 2025–26 月次
        {signed(p.holdoutLike2025_2026.meanMonthNet)}p · 総{signed(s.totalNet)}p /{' '}
        {s.totalTrades}本
      </p>
      <ul className="lab-fullspan-lessons">
        {p.lessons.slice(0, 4).map((L) => (
          <li key={L}>{L}</li>
        ))}
      </ul>
    </div>
  )
}
