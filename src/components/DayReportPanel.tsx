import { BROKER_SPREAD_PIPS } from '../lib/filters'
import {
  exportFillLogCsv,
  exportFillLogJson,
  jstDayKey,
  loadFillLog,
  rollupFillsByDay,
} from '../lib/fillLog'

interface Props {
  refreshKey?: number
  spreadCostPips?: number
}

function download(content: string, name: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/** Fixed daily cost-aware scorecard (product desk surface). */
export function DayReportPanel({
  refreshKey = 0,
  spreadCostPips = BROKER_SPREAD_PIPS,
}: Props) {
  void refreshKey
  const today = jstDayKey(Date.now())
  const days = rollupFillsByDay(loadFillLog(), spreadCostPips)
  const d = days.find((x) => x.day === today) ?? {
    day: today,
    exits: 0,
    grossPips: 0,
    slipPips: 0,
    netPips: 0,
    withBrokerFill: 0,
  }
  const spreadCost = Math.round(d.exits * spreadCostPips * 10) / 10
  const fillRate =
    d.exits > 0 ? Math.round((d.withBrokerFill / d.exits) * 100) : 0

  return (
    <section className="day-report" aria-label="本日レポート">
      <h2>本日レポート</h2>
      <p className="day-report-lead">
        JST {d.day} · スプレッドコスト {spreadCostPips}p×決済本数
      </p>
      <dl className="day-report-grid">
        <div>
          <dt>決済</dt>
          <dd>{d.exits}本</dd>
        </div>
        <div>
          <dt>グロス</dt>
          <dd>
            {d.grossPips >= 0 ? '+' : ''}
            {d.grossPips}p
          </dd>
        </div>
        <div>
          <dt>ズレ</dt>
          <dd>{d.slipPips}p</dd>
        </div>
        <div>
          <dt>スプレッド原価</dt>
          <dd>{spreadCost}p</dd>
        </div>
        <div className="day-report-net">
          <dt>ネット</dt>
          <dd className={d.netPips >= 0 ? 'up' : 'down'}>
            {d.netPips >= 0 ? '+' : ''}
            {d.netPips}p
          </dd>
        </div>
        <div>
          <dt>実約定記録</dt>
          <dd>
            {d.withBrokerFill}/{d.exits} · {fillRate}%
          </dd>
        </div>
      </dl>
      {d.exits === 0 && (
        <p className="day-report-empty">まだ本日の EXIT なし</p>
      )}
      <div className="day-report-actions">
        <button
          type="button"
          onClick={() =>
            download(
              exportFillLogCsv(),
              `kehai-fills-${today}.csv`,
              'text/csv',
            )
          }
        >
          約定CSV
        </button>
        <button
          type="button"
          onClick={() =>
            download(
              exportFillLogJson(),
              `kehai-fills-${today}.json`,
              'application/json',
            )
          }
        >
          約定JSON
        </button>
      </div>
    </section>
  )
}
