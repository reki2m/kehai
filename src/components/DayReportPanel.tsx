import type { ReactNode } from 'react'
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
  /** Session net (JST) — preferred hero when provided. */
  heroNetPips?: number
  /** Session trade count today (open+closed). */
  heroTrades?: number
  /** `hero` = pinned score · `detail` = scroll body · `full` = both. */
  variant?: 'full' | 'hero' | 'detail'
  /** Nested content inside 本日の成績 (e.g. Session Score). */
  children?: ReactNode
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

function useTodayRollup(refreshKey: number, spreadCostPips: number) {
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
  return { today, d, spreadCost: Math.round(d.exits * spreadCostPips * 10) / 10 }
}

/** Desk-top scorecard: 本日の成績 hero + optional fill detail. */
export function DayReportPanel({
  refreshKey = 0,
  spreadCostPips = BROKER_SPREAD_PIPS,
  heroNetPips,
  heroTrades,
  variant = 'full',
  children,
}: Props) {
  const { today, d, spreadCost } = useTodayRollup(refreshKey, spreadCostPips)
  const fillRate =
    d.exits > 0 ? Math.round((d.withBrokerFill / d.exits) * 100) : 0
  const net = heroNetPips ?? d.netPips
  const tradesLabel =
    heroTrades != null ? `${heroTrades}本` : `${d.exits}決済`
  const showHero = variant === 'full' || variant === 'hero'
  const showDetail = variant === 'full' || variant === 'detail'

  return (
    <section
      className={`day-report${variant === 'hero' ? ' day-report-pin' : ''}${variant === 'detail' ? ' day-report-follow' : ''}`}
      aria-label={showHero ? '本日の成績' : '本日レポート詳細'}
    >
      {showHero && (
        <header className="day-report-hero">
          <h2>本日の成績</h2>
          <p
            className={`day-report-net-hero ${net >= 0 ? 'up' : 'down'}`}
            aria-live="polite"
          >
            {net >= 0 ? '+' : ''}
            {net.toFixed(1)}
            <span>p</span>
          </p>
          <p className="day-report-lead">
            JST {d.day} · {tradesLabel}
            {d.exits > 0
              ? ` · 約定ネット ${d.netPips >= 0 ? '+' : ''}${d.netPips}p`
              : ''}
          </p>
        </header>
      )}

      {showDetail && (
        <div className="day-report-detail">
          {variant === 'detail' && <h3 className="day-report-detail-title">約定内訳</h3>}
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
              <dt>約定ネット</dt>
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
          {children ? (
            <div className="day-report-session">{children}</div>
          ) : null}
        </div>
      )}
    </section>
  )
}
