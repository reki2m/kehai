import {
  rollupWindows,
  type LedgerTrade,
  type PerfRollup,
} from '../lib/shadowLedger'

interface Props {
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

/** 成績: ラボ影（ドル円ドンチャン）が本線 · 実エントリーは参考併記. */
export function SystemReportPanel({
  lab,
  actualToday,
  actualTrades,
  nowMs,
}: Props) {
  const l = rollupWindows(lab, nowMs)

  return (
    <section className="sys-report" aria-label="成績">
      <h3>成績</h3>
      <p className="sys-lead">
        日本時間 {l.dayKey} · ラボ影（ドル円ドンチャン）· GMOスプレッド控除後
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
            <th>ラボ ドンチャン</th>
            <Cell r={l.today} />
            <Cell r={l.month} />
            <Cell r={l.all} />
          </tr>
        </tbody>
      </table>
      <p className="sys-note">
        実エントリー分（本日）: {signed(actualToday)} · {actualTrades}本 ｜
        旧デスクGO追跡は撤去 · ラボは直近5日分を再計算して保存
      </p>
    </section>
  )
}
