import { LAB_DONCHIAN_SPEC, type DonchianRun } from '../lib/labDonchian'
import {
  dailySeries,
  jstKeyFromSec,
  netAtCost,
  rollupWindows,
  strategyHealth,
  type LedgerTrade,
  type PerfRollup,
} from '../lib/shadowLedger'

interface Props {
  trades: LedgerTrade[]
  live: DonchianRun | null
  snapshotAgeSec: number | null
  error: string | null
  nowMs: number
}

const spec = LAB_DONCHIAN_SPEC

function px(n: number | null | undefined): string {
  return n == null || !Number.isFinite(n) ? '—' : n.toFixed(3)
}

function signed(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}`
}

function Stat({ label, r }: { label: string; r: PerfRollup }) {
  return (
    <div className="lab-stat">
      <dt>{label}</dt>
      <dd className={r.netPips > 0 ? 'up' : r.netPips < 0 ? 'down' : ''}>
        {signed(r.netPips)}p
      </dd>
      <small>
        {r.n}本{r.n ? ` · 勝率${r.winRate}%` : ''}
      </small>
    </div>
  )
}

function hhmm(sec: number): string {
  const d = new Date(sec * 1000)
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)
}

/** ラボ: USDJPY ドンチャン逆張りの影の検証（実エントリー不問で常時追跡）. */
export function LabShadowPanel({ trades, live, snapshotAgeSec, error, nowMs }: Props) {
  const w = rollupWindows(trades, nowMs)
  const health = strategyHealth(trades, nowMs)
  const series = dailySeries(trades, 7, nowMs)
  const maxAbs = Math.max(5, ...series.map((d) => Math.abs(d.net)))
  const recent = [...trades].slice(-6).reverse()

  const open = live?.open ?? null
  const pending = live?.pending ?? null
  const st = live?.status ?? null
  const phase = pending ? 'signal' : open ? 'hold' : 'wait'
  const side = (pending?.side ?? open?.side) as 'BUY' | 'SELL' | undefined
  const lamp = phase === 'wait' ? '' : side === 'BUY' ? 'side-buy' : 'side-sell'

  const gates = st
    ? [
        { ok: st.atrOk, text: `ボラ ATR ${st.atrPips ?? '—'}p (≥${spec.atrMin})` },
        { ok: st.hourOk, text: '時間帯（UTC0/12時台を除く）' },
        { ok: st.sessionOk, text: 'GMO通常帯（平日9:00–翌3:00）' },
      ]
    : []

  return (
    <section className={`lab-shadow ph-${phase} ${lamp}`} aria-label="ラボ ドンチャン逆張り">
      <header className="lab-shadow-head">
        <span className="eb-lamp" aria-hidden />
        <h3>ドンチャン逆張り · USDJPY</h3>
        <em>ラボ · 影の検証</em>
      </header>

      {phase === 'signal' && pending && (
        <div className="lab-state">
          <p className="lab-big">
            {pending.side === 'BUY' ? '買い' : '売り'}サイン · 次の足で逆張り
          </p>
          <dl className="eb-levels">
            <div>
              <dt>参考建値</dt>
              <dd>{px(pending.refPrice)}</dd>
            </div>
            <div className="stop">
              <dt>損切</dt>
              <dd>
                {px(pending.stop)}
                <em>−{spec.sl}p</em>
              </dd>
            </div>
            <div className="take">
              <dt>利確</dt>
              <dd>
                {px(pending.target)}
                <em>+{spec.tp}p</em>
              </dd>
            </div>
          </dl>
          <p className="lab-note">
            時間切れ {spec.hold}分 · <strong>遅れに弱い</strong>: 次の足の始値から1分以内が前提
            （2分遅れで利益が約半分、3分遅れで約1/4）· 手動なら成行で即
          </p>
        </div>
      )}

      {phase === 'hold' && open && (
        <div className="lab-state">
          <p className={`lab-big ${open.floatingPips >= 0 ? 'up' : 'down'}`}>
            {open.side === 'BUY' ? '買い' : '売り'}保有中 {signed(open.floatingPips)}p
          </p>
          <dl className="eb-levels">
            <div>
              <dt>建値</dt>
              <dd>{px(open.entry)}</dd>
            </div>
            <div className="stop">
              <dt>損切</dt>
              <dd>
                {px(open.stop)}
                <em>−{spec.sl}p</em>
              </dd>
            </div>
            <div className="take">
              <dt>利確</dt>
              <dd>
                {px(open.target)}
                <em>+{spec.tp}p</em>
              </dd>
            </div>
          </dl>
          <p className="lab-note">
            保有 {open.barsHeld}分 · 時間切れまで残り{open.barsLeft}分
            {open.beArmed ? ' · 建値ロック済み' : ''}
          </p>
        </div>
      )}

      {phase === 'wait' && (
        <div className="lab-state">
          <p className="lab-big">待機</p>
          {st && (
            <>
              <dl className="lab-wait">
                <div>
                  <dt>売りまで ↑</dt>
                  <dd>+{st.toSellPips ?? '—'}p</dd>
                </div>
                <div>
                  <dt>買いまで ↓</dt>
                  <dd>−{st.toBuyPips ?? '—'}p</dd>
                </div>
                <div>
                  <dt>{spec.n}本高値</dt>
                  <dd>{px(st.channelHigh)}</dd>
                </div>
                <div>
                  <dt>{spec.n}本安値</dt>
                  <dd>{px(st.channelLow)}</dd>
                </div>
              </dl>
              <ul className="lab-gates">
                {gates.map((g) => (
                  <li key={g.text} className={g.ok ? 'ok' : 'ng'}>
                    {g.ok ? '●' : '○'} {g.text}
                  </li>
                ))}
              </ul>
            </>
          )}
          {!st && <p className="lab-note">データ待ち…</p>}
        </div>
      )}

      <p className={`lab-health lvl-${health.level}`} role="status">
        <span aria-hidden>●</span> 健康度{' '}
        {health.level === 'ok' ? 'OK' : health.level === 'warn' ? '注意' : '休止検討'}
        {' · '}直近10日 {signed(health.net)}p（{health.n}本）
        {health.level === 'stop' && ' · −250p以下は実運用なら一旦休止（影は継続）'}
      </p>

      <dl className="lab-stats" aria-label="影の成績（エントリー不問）">
        <Stat label="本日" r={w.today} />
        <Stat label="本月" r={w.month} />
        <Stat label="通算" r={w.all} />
      </dl>

      <table className="lab-cost" aria-label="業者コスト別の影の成績">
        <thead>
          <tr>
            <th>1回のコスト</th>
            <th>本日</th>
            <th>本月</th>
            <th>通算</th>
          </tr>
        </thead>
        <tbody>
          {[
            { label: '0.2p（GMOクリック・手動のみ）', extra: 0 },
            { label: '0.5p（OANDA MT5 東京）', extra: 0.3 },
            { label: '1.1p（GMOコインAPI概算）', extra: 0.9 },
          ].map((row) => (
            <tr key={row.label}>
              <th>{row.label}</th>
              {[w.today, w.month, w.all].map((r, i) => {
                const v = netAtCost(r, row.extra)
                return (
                  <td key={i} className={v > 0 ? 'up' : v < 0 ? 'down' : ''}>
                    {signed(v)}p
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="lab-spark" aria-label="直近7日の日別ネット">
        {series.map((d) => (
          <span
            key={d.day}
            className={d.net > 0 ? 'up' : d.net < 0 ? 'down' : ''}
            title={`${d.day} ${signed(d.net)}p (${d.n}本)`}
            style={{ ['--h' as string]: `${Math.round((Math.abs(d.net) / maxAbs) * 100)}%` }}
          />
        ))}
      </div>

      {recent.length > 0 && (
        <ul className="lab-recent">
          {recent.map((t) => (
            <li key={t.id} className={t.netPips >= 0 ? 'up' : 'down'}>
              <span>
                {jstKeyFromSec(t.exitTime).slice(5)} {hhmm(t.exitTime)}
              </span>
              <span>{t.side === 'BUY' ? '買' : '売'}</span>
              <span>{t.reason}</span>
              <strong>{signed(t.netPips)}p</strong>
            </li>
          ))}
        </ul>
      )}

      <p className="lab-note">
        前提: GMO {spec.spreadPips}p/回 · SL{spec.sl}/TP{spec.tp} · +{spec.beTrig}pで建値+{spec.beLock}pへ ·
        保有{spec.hold}分 · 日次−{spec.dayLossCap}pで停止 · 研究値 ≈ +126p/月（コスト+0.1pで+99p/月）·
        最悪月 ≈ −270p · 最大DD ≈ 550〜760p（1万通貨あたり 最悪月 −2.7万円・最大DD −7.6万円）
        {snapshotAgeSec != null
          ? ` · 集計データ ${Math.round(snapshotAgeSec / 60)}分遅れ`
          : ''}
        {error ? ` · 取得エラー: ${error}` : ''}
      </p>
    </section>
  )
}
