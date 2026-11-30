import {
  exportFillLogCsv,
  exportFillLogJson,
  importClosedAsFills,
  loadFillLog,
  rollupFillsByDay,
  type FillRecord,
} from '../lib/fillLog'
import type { ClosedTrade } from '../lib/sessionStats'
import { toJstParts } from '../lib/jstTime'
import { BROKER_SPREAD_PIPS } from '../lib/filters'

interface Props {
  closed: ClosedTrade[]
  boardSource: 'synthetic' | 'broker'
  boardSpreadPips: number
  refreshKey?: number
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

function jst(ms: number): string {
  const p = toJstParts(Math.floor(ms / 1000))
  return `${p.m}/${p.day} ${p.h}:${p.min}`
}

/** Broker fill audit — step 1 toward real board + fill logging. */
export function FillLogPanel({
  closed,
  boardSource,
  boardSpreadPips,
  refreshKey = 0,
}: Props) {
  const rows: FillRecord[] = loadFillLog()
  const days = rollupFillsByDay(rows, 0)
  const today = days[0]
  void refreshKey

  return (
    <section className="fill-log" aria-label="約定ログ">
      <h2>約定ログ</h2>
      <p className="fill-log-lead">
        板 {boardSource === 'broker' ? 'ブローカー' : '合成'} · 表示スプレッド{' '}
        {boardSpreadPips.toFixed(1)}p
        {boardSource === 'synthetic'
          ? `（GMO想定 ${BROKER_SPREAD_PIPS}p · 実板は VITE_BROKER_BOARD_URL）`
          : ''}
      </p>
      {today ? (
        <p className="fill-log-day">
          {today.day} · 決済{today.exits}本 · ネット{today.netPips >= 0 ? '+' : ''}
          {today.netPips}p · ズレ計{today.slipPips}p · 実約定
          {today.withBrokerFill}/{today.exits}
        </p>
      ) : (
        <p className="fill-log-day">まだ EXIT 記録なし</p>
      )}
      <div className="fill-log-actions">
        <button
          type="button"
          onClick={() => {
            const n = importClosedAsFills(closed)
            download(
              exportFillLogCsv(),
              `kehai-fills-${Date.now()}.csv`,
              'text/csv',
            )
            if (n > 0) {
              /* import persisted; parent may remount via refresh */
            }
          }}
        >
          Sessionから取込+CSV
        </button>
        <button
          type="button"
          onClick={() =>
            download(
              exportFillLogJson(),
              `kehai-fills-${Date.now()}.json`,
              'application/json',
            )
          }
        >
          JSON
        </button>
      </div>
      <ul className="fill-log-list">
        {rows
          .filter((r) => r.kind === 'EXIT')
          .slice(-8)
          .reverse()
          .map((r) => (
            <li key={r.id}>
              {jst(r.at)} · {r.side} {r.exit ?? 'EXIT'}{' '}
              {r.pnlPips != null
                ? `${r.pnlPips >= 0 ? '+' : ''}${r.pnlPips}p`
                : '—'}
              {r.fillPrice != null ? ` · 約定${r.fillPrice}` : ' · 想定のみ'}
            </li>
          ))}
      </ul>
    </section>
  )
}
