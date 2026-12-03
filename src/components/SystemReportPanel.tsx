import { getPair, type PairId } from '../lib/pairs'
import {
  rollupWindows,
  type LedgerTrade,
  type PerfRollup,
} from '../lib/shadowLedger'

interface Props {
  desk: LedgerTrade[]
  lab: LedgerTrade[]
  /** Net of what the operator actually entered (for comparison). */
  actualToday: number
  actualTrades: number
  nowMs: number
}

function signed(n: number): string {
  return `${n > 0 ? '+' : ''}${n.toFixed(1)}p`
}

function Cell({ r }: { r: PerfRollup }) {
  return (
    <td className={r.netPips > 0 ? 'up' : r.netPips < 0 ? 'down' : ''}>
      <strong>{signed(r.netPips)}</strong>
      <small>
        {r.n}本{r.n ? ` · ${r.winRate}%` : ''}
      </small>
    </td>
  )
}

/** 成績（エントリー不問）: 本日 / 本月 / 通算 — デスクGO全追跡 とラボ影. */
export function SystemReportPanel({ desk, lab, actualToday, actualTrades, nowMs }: Props) {
  const d = rollupWindows(desk, nowMs)
  const l = rollupWindows(lab, nowMs)

  const monthKey = d.monthKey
  const byPair = new Map<string, { net: number; n: number }>()
  for (const t of desk) {
    const k = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date(t.exitTime * 1000))
    if (k.slice(0, 7) !== monthKey) continue
    const cur = byPair.get(t.pairId) ?? { net: 0, n: 0 }
    cur.net += t.netPips
    cur.n += 1
    byPair.set(t.pairId, cur)
  }

  return (
    <section className="sys-report" aria-label="成績（エントリー不問）">
      <h3>成績（エントリー不問）</h3>
      <p className="sys-lead">
        日本時間 {d.dayKey} · 押さなくても全サインを機械的に追跡（GMOスプレッド控除後）
      </p>
      <table className="sys-table">
        <thead>
          <tr>
            <th />
            <th>本日</th>
            <th>本月</th>
            <th>通算</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>デスクGO全追跡</th>
            <Cell r={d.today} />
            <Cell r={d.month} />
            <Cell r={d.all} />
          </tr>
          <tr>
            <th>ラボ ドンチャン</th>
            <Cell r={l.today} />
            <Cell r={l.month} />
            <Cell r={l.all} />
          </tr>
        </tbody>
      </table>
      {byPair.size > 0 && (
        <ul className="sys-pairs" aria-label="デスクGO 銘柄別 今月">
          {[...byPair.entries()]
            .sort((a, b) => b[1].net - a[1].net)
            .map(([id, v]) => (
              <li key={id} className={v.net >= 0 ? 'up' : 'down'}>
                <span>{getPair(id as PairId).label}</span>
                <strong>{signed(Math.round(v.net * 10) / 10)}</strong>
                <small>{v.n}本</small>
              </li>
            ))}
        </ul>
      )}
      <p className="sys-note">
        実エントリー分（本日）: {signed(actualToday)} · {actualTrades}本 ｜
        デスクGO追跡はアプリ稼働中のみ。ラボは直近5日分を再計算して保存。
      </p>
    </section>
  )
}
