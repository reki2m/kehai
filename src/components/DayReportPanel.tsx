import type { ReactNode } from 'react'
import { BROKER_SPREAD_PIPS } from '../lib/filters'
import type { DailyPerf, PerfWindows } from '../lib/shadowLedger'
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
  /**
   * Lab shadow score (USDJPY Donchian). When set it becomes the hero;
   * the manually-entered result is shown as a secondary line.
   */
  system?: PerfWindows
  /** Hero lead label — default ラボ影. */
  systemLabel?: string
  /** Last JST days of lab shadow (oldest first). Shown inside 本日の成績. */
  recentDays?: DailyPerf[]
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
  system,
  systemLabel = 'ラボ影',
  recentDays,
  children,
}: Props) {
  const { today, d, spreadCost } = useTodayRollup(refreshKey, spreadCostPips)
  const fillRate =
    d.exits > 0 ? Math.round((d.withBrokerFill / d.exits) * 100) : 0
  const net = heroNetPips ?? d.netPips
  const heroValue = system ? system.today.netPips : net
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
            className={`day-report-net-hero ${heroValue >= 0 ? 'up' : 'down'}`}
            aria-live="polite"
          >
            {heroValue >= 0 ? '+' : ''}
            {heroValue.toFixed(1)}
            <span>p</span>
          </p>
          {system ? (
            <>
              <p className="day-report-lead">
                日本時間 {system.dayKey} · {systemLabel} {system.today.n}本
                {system.today.n ? ` · 勝率${system.today.winRate}%` : ''}
                {' · '}実エントリー {net >= 0 ? '+' : ''}
                {net.toFixed(1)}p（{tradesLabel}）
              </p>
              <ul className="day-report-windows" aria-label="本日・本月・通算">
                <li>
                  <span>本日</span>
                  <strong className={system.today.netPips >= 0 ? 'up' : 'down'}>
                    {system.today.netPips >= 0 ? '+' : ''}
                    {system.today.netPips.toFixed(1)}p
                  </strong>
                  <small>{system.today.n}本</small>
                </li>
                <li>
                  <span>本月</span>
                  <strong className={system.month.netPips >= 0 ? 'up' : 'down'}>
                    {system.month.netPips >= 0 ? '+' : ''}
                    {system.month.netPips.toFixed(1)}p
                  </strong>
                  <small>{system.month.n}本</small>
                </li>
                <li>
                  <span>通算</span>
                  <strong className={system.all.netPips >= 0 ? 'up' : 'down'}>
                    {system.all.netPips >= 0 ? '+' : ''}
                    {system.all.netPips.toFixed(1)}p
                  </strong>
                  <small>{system.all.n}本</small>
                </li>
              </ul>
              {recentDays && recentDays.length > 0 && (
                <div className="day-report-recent" aria-label="直近の日別成績">
                  <p className="day-report-recent-head">直近7日（ラボ影）</p>
                  <ol>
                    {recentDays.map((d) => (
                      <li key={d.day} title={`${d.day} ${d.n}本`}>
                        <span>{d.day.slice(8)}</span>
                        <strong
                          className={
                            d.net > 0 ? 'up' : d.net < 0 ? 'down' : ''
                          }
                        >
                          {d.n ? `${d.net >= 0 ? '+' : ''}${d.net.toFixed(1)}` : '—'}
                        </strong>
                        <small>{d.n ? `${d.n}本` : '休'}</small>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </>
          ) : (
            <p className="day-report-lead">
              日本時間 {d.day} · {tradesLabel}
              {d.exits > 0
                ? ` · 約定ネット ${d.netPips >= 0 ? '+' : ''}${d.netPips}p`
                : ''}
            </p>
          )}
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
