import type { LabWeeklyReport } from '../lib/labWeeklyReport'

function signed(n: number, digits = 1): string {
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}`
}

function cell(
  label: string,
  n: number,
  net: number,
  winRate: number | null,
): { label: string; text: string; cls: string } {
  return {
    label,
    text: n
      ? `${signed(net)}p / ${n}本${winRate != null ? ` · 勝率${winRate}%` : ''}`
      : '—',
    cls: net > 0 ? 'up' : net < 0 ? 'down' : '',
  }
}

/** Side-by-side shadow vs fill for the current JST week. */
export function LabWeeklyReportPanel({ report }: { report: LabWeeklyReport }) {
  const rows = [
    cell('影（研究）', report.shadow.n, report.shadow.net, report.shadow.winRate),
    cell('自分の約定', report.fill.n, report.fill.net, report.fill.winRate),
    cell('定時内', report.onTime.n, report.onTime.net, report.onTime.winRate),
    cell('遅延', report.late.n, report.late.net, report.late.winRate),
    cell(
      '時間切れ後',
      report.afterTimeUp.n,
      report.afterTimeUp.net,
      report.afterTimeUp.winRate,
    ),
  ]

  return (
    <div className="lab-week" aria-label="週次 影と約定の差分">
      <p className="lab-note">
        影vs約定の差分 {report.weekKey}（{report.fromDay.slice(5)}〜
        {report.toDay.slice(5)} JST）
        {report.fill.openN > 0 ? ` · 未決済 ${report.fill.openN}` : ''}
      </p>
      <dl className="lab-week-grid">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd className={r.cls}>{r.text}</dd>
          </div>
        ))}
        <div>
          <dt>影との差</dt>
          <dd className={report.gapPips > 0 ? 'up' : report.gapPips < 0 ? 'down' : ''}>
            {signed(report.gapPips)}p
          </dd>
        </div>
        <div>
          <dt>スベリ</dt>
          <dd>
            {report.slip.n
              ? `平均 ${report.slip.avg != null && report.slip.avg > 0 ? '+' : ''}${report.slip.avg ?? '—'}p（${report.slip.n}件）`
              : '—'}
          </dd>
        </div>
        <div>
          <dt>反応</dt>
          <dd>
            {report.react.n
              ? `平均 ${report.react.avgSec}秒 · 60秒内 ${report.react.within60 ?? '—'}%`
              : '—'}
          </dd>
        </div>
      </dl>
      <p className="lab-note">{report.lessons.join(' · ')}</p>
    </div>
  )
}
