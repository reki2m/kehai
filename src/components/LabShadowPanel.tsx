import { useState } from 'react'
import {
  LAB_DONCHIAN_SPEC,
  labOrderCard,
  labStandby,
  type DonchianRun,
} from '../lib/labDonchian'
import {
  labManualStats,
  type LabManualEntry,
} from '../lib/labManual'
import {
  labJournalStats,
  makeLabJournalEntry,
  type LabJournalTrade,
} from '../lib/labJournal'
import { listShadowJournalProposals } from '../lib/labJournalSync'
import type { LabLearnOverlay } from '../lib/labLearn'
import type { LabCoreState } from '../lib/labCoreStore'
import type { LabCloudBundle, LabSyncMeta } from '../lib/labCloudSync'
import { buildLabWeeklyReport } from '../lib/labWeeklyReport'
import { labRitualMode } from '../lib/labRitual'
import { LabCloudSyncBar } from './LabCloudSyncBar'
import { LabWeeklyReportPanel } from './LabWeeklyReportPanel'
import { LabBrokerBox } from './LabBrokerBox'
import { LabDeskScorePanel } from './LabDeskScorePanel'
import { LabFullSpanPanel } from './LabFullSpanPanel'
import { LabRitualPanel } from './LabRitualPanel'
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
  liveLagSec: number | null
  liveSource: string | null
  error: string | null
  nowMs: number
  manual: LabManualEntry[]
  journal: LabJournalTrade[]
  learn: LabLearnOverlay
  core: LabCoreState
  syncBusy: boolean
  syncStatus: string | null
  syncMeta: LabSyncMeta
  onAck: (e: LabManualEntry) => void
  onJournalEntry: (t: LabJournalTrade) => void
  onJournalClose: (
    id: string,
    exit: {
      exitTime: number
      exitPrice: number
      exit: 'SL' | 'TP' | 'TIME' | 'BE' | 'MANUAL' | 'OTHER'
    },
  ) => void
  /** One-tap accept a shadow exit into the operator journal. */
  onAcceptShadow: (t: LedgerTrade) => void
  onSyncNow: () => void
  onImportBundle: (b: LabCloudBundle) => void
  onExportBundle: () => LabCloudBundle
  onSyncKeyChange: (key: string | null) => void
  /** Send a sample voice + Discord alert to verify the setup. */
  onTestAlert?: () => void
}

const spec = LAB_DONCHIAN_SPEC

function px(n: number | null | undefined): string {
  return n == null || !Number.isFinite(n) ? '—' : n.toFixed(3)
}

function signed(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}`
}

/** Buy stop is below; sell stop is above. */
function stopDirJa(side: 'BUY' | 'SELL'): '上' | '下' {
  return side === 'BUY' ? '下' : '上'
}

function tpDirJa(side: 'BUY' | 'SELL'): '上' | '下' {
  return side === 'BUY' ? '上' : '下'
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

function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r.toString().padStart(2, '0')}`
}

/** Countdown bar for entry window (1 min) or hold window (30 min). */
function LabTimer({
  label,
  remainSec,
  totalSec,
  untilLabel,
}: {
  label: string
  remainSec: number
  totalSec: number
  untilLabel?: string
}) {
  const pct =
    totalSec > 0 ? Math.max(0, Math.min(100, (remainSec / totalSec) * 100)) : 0
  const done = remainSec <= 0
  const urgent = !done && remainSec <= 60
  return (
    <div
      className={`lab-timer${urgent ? ' urgent' : ''}${done ? ' done' : ''}`}
      role="timer"
      aria-label={`${label} 残り${formatMmSs(remainSec)}`}
    >
      <div className="lab-timer-head">
        <span>{label}</span>
        <strong>{done ? '時間切れ' : formatMmSs(remainSec)}</strong>
      </div>
      <div className="lab-timer-bar" aria-hidden>
        <i style={{ width: `${pct}%` }} />
      </div>
      {untilLabel && !done && (
        <p className="lab-timer-until">まで {untilLabel}</p>
      )}
    </div>
  )
}

/** ラボ: USDJPY ドンチャン逆張りの影の検証（実エントリー不問で常時追跡）. */
export function LabShadowPanel({
  trades,
  live,
  snapshotAgeSec,
  liveLagSec,
  liveSource,
  error,
  nowMs,
  manual,
  journal,
  learn,
  core,
  syncBusy,
  syncStatus,
  syncMeta,
  onAck,
  onJournalEntry,
  onJournalClose,
  onAcceptShadow,
  onSyncNow,
  onImportBundle,
  onExportBundle,
  onSyncKeyChange,
  onTestAlert,
}: Props) {
  const [fill, setFill] = useState('')
  const [manualSide, setManualSide] = useState<'BUY' | 'SELL'>('BUY')
  const [manualPx, setManualPx] = useState('')
  const [closePx, setClosePx] = useState('')
  const w = rollupWindows(trades, nowMs)
  const jStats = labJournalStats(journal)
  const openJournal = journal.filter((t) => t.status === 'open')
  const proposals = listShadowJournalProposals(journal, trades, 6)
  const weekReport = buildLabWeeklyReport({
    shadow: trades,
    journal,
    manual,
    nowMs,
  })
  const liveSpec = {
    ...spec,
    ...core.delta,
    standbyPips: learn.standbyPips,
    dayLossCap: learn.dayLossCap,
  }
  const health = strategyHealth(trades, nowMs)
  const series = dailySeries(trades, 7, nowMs)
  const maxAbs = Math.max(5, ...series.map((d) => Math.abs(d.net)))
  const recent = [...trades].slice(-6).reverse()

  const open = live?.open ?? null
  const pending = live?.pending ?? null
  const st = live?.status ?? null
  const standby =
    live && !pending && !open ? labStandby(live, liveSpec) : null
  const phase = pending ? 'signal' : open ? 'hold' : standby ? 'standby' : 'wait'
  const side = (pending?.side ?? open?.side ?? standby?.side) as
    | 'BUY'
    | 'SELL'
    | undefined
  const lamp =
    phase === 'wait' ? '' : side === 'BUY' ? 'side-buy' : 'side-sell'

  const gates = st
    ? [
        { ok: st.atrOk, text: `ボラ ATR ${st.atrPips ?? '—'}p (≥${spec.atrMin})` },
        {
          ok: st.hourOk,
          text: `時間帯（UTC ${spec.excludeUtcHours.join('/')}時台を除く）`,
        },
        { ok: st.sessionOk, text: 'GMO通常帯（平日9:00–翌3:00）' },
      ]
    : []

  return (
    <section className={`lab-shadow ph-${phase} ${lamp}`} aria-label="ラボ ドンチャン逆張り">
      <header className="lab-shadow-head">
        <span className="eb-lamp" aria-hidden />
        <h3>ドンチャン逆張り · ドル円</h3>
        <em>個人運用 · ライブ + 標準フロー</em>
        {onTestAlert && (
          <button
            type="button"
            className="lab-test"
            onClick={onTestAlert}
            title="サンプルの音声 + Discord通知を送って設定を確認します"
          >
            通知テスト
          </button>
        )}
      </header>

      <LabRitualPanel
        trades={trades}
        journal={journal}
        manual={manual}
        learn={learn}
        core={core}
        syncMeta={syncMeta}
        liveLagSec={liveLagSec}
        nowMs={nowMs}
        onSyncNow={onSyncNow}
      />

      <LabCloudSyncBar
        busy={syncBusy}
        status={syncStatus}
        meta={syncMeta}
        onSyncNow={onSyncNow}
        onImportBundle={onImportBundle}
        onExportBundle={onExportBundle}
        onKeyChange={onSyncKeyChange}
      />

      <LabDeskScorePanel />
      <LabFullSpanPanel nowMs={nowMs} />

      {liveLagSec != null && liveLagSec > 15 && (
        <p className="lab-warn" role="alert">
          データ遅れ {liveLagSec}秒（{liveSource ?? '—'}）— 手動の「1分以内」が厳しい状態です
        </p>
      )}

      {phase === 'signal' && pending && (() => {
        const card = labOrderCard(pending.side, pending.refPrice, pending.time + 60)
        const actionableAt = pending.time + 60
        const age = Math.max(0, Math.floor(nowMs / 1000) - actionableAt)
        const acked = manual.some((m) => m.signalTime === pending.time)
        const late = age > 60
        return (
          <div className="lab-state">
            <p className={`lab-big lab-urgent${late ? ' late' : ''}`}>
              {card.sideJa} 成行で今すぐ · {age}秒{late ? ' 1分超' : ''}
            </p>
            <LabTimer
              label="成行タイム（1分）"
              remainSec={Math.max(0, 60 - age)}
              totalSec={60}
            />
            <LabTimer
              label={`保有タイマー（${spec.hold}分）`}
              remainSec={Math.max(0, card.exitBy - Math.floor(nowMs / 1000))}
              totalSec={spec.hold * 60}
              untilLabel={`${hhmm(card.exitBy)} 手仕舞い`}
            />
            <dl className="eb-levels">
              <div>
                <dt>参考建値</dt>
                <dd>{px(card.ref)}</dd>
              </div>
              <div className="stop">
                <dt>損切 −{spec.sl}p</dt>
                <dd>
                  {px(card.stop)}
                  <em>建値の{stopDirJa(pending.side)}に{spec.sl}p</em>
                </dd>
              </div>
              <div className="take">
                <dt>利確 +{spec.tp}p</dt>
                <dd>
                  {px(card.target)}
                  <em>建値の{tpDirJa(pending.side)}に{spec.tp}p</em>
                </dd>
              </div>
              <div className="take">
                <dt>建値ロック +{spec.beTrig}p</dt>
                <dd>
                  {px(card.beTrigger)}
                  <em>
                    到達したら損切を{px(card.beLockPrice)}（建値+{spec.beLock}p）へ
                  </em>
                </dd>
              </div>
            </dl>
            <p className="lab-note">
              損切 {px(card.stop)}（−{spec.sl}p）· 利確 {px(card.target)}（+{spec.tp}p）·
              手仕舞い {hhmm(card.exitBy)}（{spec.hold}分）
            </p>
            <LabBrokerBox
              side={pending.side}
              refPrice={card.ref}
              stop={card.stop}
              target={card.target}
              signalTime={pending.time}
              onFilled={(fillPrice) => {
                const ackAt = Math.floor(Date.now() / 1000)
                const pxFill =
                  fillPrice != null && fillPrice > 0 ? fillPrice : pending.refPrice
                onAck({
                  id: `${pending.time}`,
                  signalTime: pending.time,
                  side: pending.side,
                  refPrice: pending.refPrice,
                  actionableAt,
                  ackAt,
                  fillPrice: fillPrice != null && fillPrice > 0 ? fillPrice : null,
                  pip: spec.pip,
                })
                onJournalEntry(
                  makeLabJournalEntry({
                    side: pending.side,
                    signalTime: pending.time,
                    actionableAt,
                    entryTime: ackAt,
                    entryPrice: pxFill,
                    exitBy: card.exitBy,
                    holdMin: liveSpec.hold,
                    slPips: liveSpec.sl,
                    tpPips: liveSpec.tp,
                    pip: liveSpec.pip,
                    note: 'GMOプロキシ発注',
                  }),
                )
              }}
            />
            {acked ? (
              <p className="lab-note up">入った記録済み</p>
            ) : (
              <form
                className="lab-ack"
                onSubmit={(ev) => {
                  ev.preventDefault()
                  const v = Number(fill.replace(/,/g, ''))
                  const ackAt = Math.floor(Date.now() / 1000)
                  const fillPrice = Number.isFinite(v) && v > 0 ? v : pending.refPrice
                  onAck({
                    id: `${pending.time}`,
                    signalTime: pending.time,
                    side: pending.side,
                    refPrice: pending.refPrice,
                    actionableAt,
                    ackAt,
                    fillPrice: Number.isFinite(v) && v > 0 ? v : null,
                    pip: spec.pip,
                  })
                  onJournalEntry(
                    makeLabJournalEntry({
                      side: pending.side,
                      signalTime: pending.time,
                      actionableAt,
                      entryTime: ackAt,
                      entryPrice: fillPrice,
                      exitBy: card.exitBy,
                      holdMin: liveSpec.hold,
                      slPips: liveSpec.sl,
                      tpPips: liveSpec.tp,
                      pip: liveSpec.pip,
                    }),
                  )
                  setFill('')
                }}
              >
                <input
                  inputMode="decimal"
                  placeholder="約定価格（任意）"
                  value={fill}
                  onChange={(e) => setFill(e.target.value)}
                  aria-label="約定価格"
                />
                <button type="submit">入った（手動記録）</button>
              </form>
            )}
          </div>
        )
      })()}

      {phase === 'hold' && open && (
        <div className="lab-state">
          <p className={`lab-big ${open.floatingPips >= 0 ? 'up' : 'down'}`}>
            {open.side === 'BUY' ? '買い' : '売り'}保有中 {signed(open.floatingPips)}p
          </p>
          {(() => {
            const card = labOrderCard(open.side, open.entry, open.entryTime)
            const nowSec = Math.floor(nowMs / 1000)
            const remain = Math.max(0, card.exitBy - nowSec)
            return (
              <>
                <LabTimer
                  label={`保有タイマー（${spec.hold}分）`}
                  remainSec={remain}
                  totalSec={spec.hold * 60}
                  untilLabel={`${hhmm(card.exitBy)} 手仕舞い`}
                />
                <dl className="eb-levels">
                  <div>
                    <dt>建値</dt>
                    <dd>{px(open.entry)}</dd>
                  </div>
                  <div className="stop">
                    <dt>
                      {open.beArmed ? `損切（ロック後）` : `損切 −${spec.sl}p`}
                    </dt>
                    <dd>
                      {px(open.stop)}
                      <em>
                        {open.beArmed
                          ? `建値+${spec.beLock}p付近`
                          : `建値の${stopDirJa(open.side)}に${spec.sl}p`}
                      </em>
                    </dd>
                  </div>
                  <div className="take">
                    <dt>利確 +{spec.tp}p</dt>
                    <dd>
                      {px(open.target)}
                      <em>建値の{tpDirJa(open.side)}に{spec.tp}p</em>
                    </dd>
                  </div>
                </dl>
                <p className="lab-note">
                  損切 {px(open.stop)} · 利確 {px(open.target)}（+{spec.tp}p）·
                  経過 {open.barsHeld}分 / {spec.hold}分
                  {open.beArmed
                    ? ` · 建値ロック済: 損切は ${px(card.beLockPrice)}`
                    : ` · ${px(card.beTrigger)}（+${spec.beTrig}p）で損切を ${px(card.beLockPrice)} へ`}
                </p>
              </>
            )
          })()}
        </div>
      )}

      {(phase === 'wait' || phase === 'standby') && (
        <div className="lab-state">
          <p className={`lab-big${standby ? ' lab-standby' : ''}`}>
            {standby
              ? `待機 · ${standby.side === 'BUY' ? '買い' : '売り'}寄り あと${standby.remainPips.toFixed(1)}p`
              : '待機'}
          </p>
          {standby && (
            <p className="lab-note">
              チャネル接近中 · まだ入らない（帯 ≤{liveSpec.standbyPips}p）·
              ブレイク確定で成行案内
            </p>
          )}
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

      {/* Weekend ritual already shows gap; keep detailed panel on weekdays only. */}
      {labRitualMode(nowMs) !== 'weekend' && (
        <LabWeeklyReportPanel report={weekReport} />
      )}

      <div className="lab-journal">
        <p className="lab-note">
          全履歴 {jStats.n}本 · 未決済 {jStats.openN} · 遅延 {jStats.lateN} ·
          時間切れ後 {jStats.afterTimeUpN}
          {jStats.winRate != null
            ? ` · 直近勝率 ${jStats.winRate}% / ネット ${signed(jStats.netPips)}p`
            : ''}
        </p>
        <p className="lab-note">
          自主学習 [{learn.mode}] {learn.lessons.join(' · ')}
          {learn.pauseNewSignals
            ? ` · 新規通知一時停止${learn.pauseReason ? `（${learn.pauseReason}）` : ''}`
            : ''}
          {learn.resumeHint ? ` · ${learn.resumeHint}` : ''}
        </p>
        {proposals.length > 0 && (
          <ul className="lab-recent" aria-label="影からの記録候補">
            {proposals.map((s) => (
              <li key={s.id} className={s.netPips >= 0 ? 'up' : 'down'}>
                <span>
                  影 {s.side === 'BUY' ? '買' : '売'} {s.reason}{' '}
                  {signed(s.netPips)}p
                </span>
                <button type="button" onClick={() => onAcceptShadow(s)}>
                  影どおり記録
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="lab-manual-box">
          <p className="lab-note">
            「入った」済みは影の決済で自動記録。未記録の影は上の候補から1タップ。時間切れ後の手動も可。
          </p>
          <form
            className="lab-ack"
            onSubmit={(ev) => {
              ev.preventDefault()
              const v = Number(manualPx.replace(/,/g, ''))
              if (!Number.isFinite(v) || v <= 0) return
              const nowSec = Math.floor(Date.now() / 1000)
              const signalTime = pending?.time ?? open?.signalTime ?? nowSec
              const actionableAt = pending
                ? pending.time + 60
                : open
                  ? open.entryTime
                  : nowSec
              const exitBy =
                open != null
                  ? open.entryTime + liveSpec.hold * 60
                  : labOrderCard(manualSide, v, actionableAt, liveSpec).exitBy
              onJournalEntry(
                makeLabJournalEntry({
                  side: manualSide,
                  signalTime,
                  actionableAt,
                  entryTime: nowSec,
                  entryPrice: v,
                  exitBy,
                  holdMin: liveSpec.hold,
                  slPips: liveSpec.sl,
                  tpPips: liveSpec.tp,
                  pip: liveSpec.pip,
                }),
              )
              setManualPx('')
            }}
          >
            <select
              aria-label="手動サイド"
              value={manualSide}
              onChange={(e) => setManualSide(e.target.value as 'BUY' | 'SELL')}
            >
              <option value="BUY">買い</option>
              <option value="SELL">売り</option>
            </select>
            <input
              inputMode="decimal"
              placeholder="約定価格"
              value={manualPx}
              onChange={(e) => setManualPx(e.target.value)}
              aria-label="手動約定価格"
            />
            <button type="submit">手動エントリー記録</button>
          </form>
        </div>
        {openJournal.length > 0 && (
          <ul className="lab-recent" aria-label="未決済ジャーナル">
            {openJournal.map((t) => (
              <li key={t.id}>
                <span>
                  {t.side === 'BUY' ? '買' : '売'} {px(t.entryPrice)}
                  {t.afterTimeUp ? ' · 時間切れ後' : t.lateEntry ? ' · 遅延' : ''}
                </span>
                <form
                  className="lab-ack"
                  onSubmit={(ev) => {
                    ev.preventDefault()
                    const v = Number(closePx.replace(/,/g, ''))
                    if (!Number.isFinite(v) || v <= 0) return
                    onJournalClose(t.id, {
                      exitTime: Math.floor(Date.now() / 1000),
                      exitPrice: v,
                      exit: 'MANUAL',
                    })
                    setClosePx('')
                  }}
                >
                  <input
                    inputMode="decimal"
                    placeholder="決済価格"
                    value={closePx}
                    onChange={(e) => setClosePx(e.target.value)}
                    aria-label="決済価格"
                  />
                  <button type="submit">決済記録</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(() => {
        const st = labManualStats(manual)
        if (st.n === 0) {
          return (
            <p className="lab-note">
              反応時間: 「入った」/手動記録で計測（目標60秒以内）。時間切れ後の建玉も履歴に残す。
            </p>
          )
        }
        return (
          <p className="lab-note">
            反応時間（直近{st.n}回）: 平均 {st.avgReactSec}秒 · 60秒以内 {st.within60}% ·
            120秒以内 {st.within120}%
            {st.avgSlip != null ? ` · 約定ずれ 平均 ${st.avgSlip > 0 ? '+' : ''}${st.avgSlip}p（${st.slipN}件）` : ''}
          </p>
        )
      })()}

      <p className="lab-note">
        前提: GMO {spec.spreadPips}p/回 · 進化コア N{liveSpec.n}/ATR≥{liveSpec.atrMin}/cool
        {liveSpec.cool} · 損切{liveSpec.sl}/利確{liveSpec.tp} · 保有{liveSpec.hold}分 ·
        学習中の日次上限 {liveSpec.dayLossCap ?? '—'}p · 待機帯 {liveSpec.standbyPips}p ·
        コア理由: {core.reasons.join(' · ') || 'ロック'} ·
        帯内進化はholdout再監査合格のみ採用（NGはロック復帰）·
        holdout 2025-01〜 ≈ +90p/月（最悪≈−106）
        {snapshotAgeSec != null
          ? ` · 集計データ ${Math.round(snapshotAgeSec / 60)}分遅れ`
          : ''}
        {error ? ` · 取得エラー: ${error}` : ''}
      </p>
    </section>
  )
}
