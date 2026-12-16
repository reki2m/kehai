import { SIMPLE, type SimpleSignal } from '../lib/simpleSignal'
import { LAB_DONCHIAN_SPEC } from '../lib/labDonchian'
import type { PairMeta } from '../lib/pairs'
import { unitLabel } from '../lib/pairs'

interface Props {
  signal: SimpleSignal
  pair: PairMeta
  inPosition: boolean
  /** Live open ±pips when in a marked trade. */
  openPips?: number | null
  openLevels?: {
    entry: number
    sl: number
    tp: number
    beArmed: boolean
    slPips: number
    tpPips: number
  } | null
  /** Live bid (売値) / ask (買値) flanking WAIT. */
  bid?: string
  ask?: string
  changeText?: string
  changeUp?: boolean
  spreadLabel?: string
  barElapsedSec?: number | null
  barSeconds?: number | null
  /** Wall clock for hold countdown (ms). */
  nowMs?: number
}

function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r.toString().padStart(2, '0')}`
}

function hhmmJst(sec: number): string {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(sec * 1000))
}

export function SimpleBoard({
  signal,
  pair,
  inPosition,
  openPips = null,
  openLevels = null,
  bid = '—',
  ask = '—',
  changeText,
  changeUp = true,
  spreadLabel,
  barElapsedSec = null,
  barSeconds = null,
  nowMs = Date.now(),
}: Props) {
  const tone =
    signal.action === 'BUY' || signal.action === 'READY_BUY'
      ? 'bull'
      : signal.action === 'SELL' || signal.action === 'READY_SELL'
        ? 'bear'
        : 'neutral'

  const actionClass =
    signal.action === 'BUY'
      ? 'action-buy'
      : signal.action === 'SELL'
        ? 'action-sell'
        : signal.action === 'READY_BUY'
          ? 'action-ready-buy'
          : signal.action === 'READY_SELL'
            ? 'action-ready-sell'
            : 'action-wait'

  const showGrade =
    signal.action === 'BUY' ||
    signal.action === 'SELL' ||
    signal.action === 'READY_BUY' ||
    signal.action === 'READY_SELL'

  const showBar =
    barElapsedSec != null &&
    barSeconds != null &&
    barSeconds > 0 &&
    Number.isFinite(barElapsedSec)
  const elapsed = showBar
    ? Math.max(0, Math.min(barSeconds! - 1, Math.floor(barElapsedSec!)))
    : 0
  const remain = showBar ? Math.max(0, barSeconds! - elapsed) : 0

  const holdMin = signal.holdMin
  const holdExitBy = signal.holdExitBy
  const showHoldTimer =
    holdExitBy != null &&
    holdMin != null &&
    holdMin > 0 &&
    (signal.label === '買い保有' ||
      signal.label === '売り保有' ||
      inPosition)
  const holdTotalSec = showHoldTimer ? holdMin! * 60 : 0
  const holdRemainSec = showHoldTimer
    ? Math.max(0, holdExitBy! - Math.floor(nowMs / 1000))
    : 0
  const holdDone = showHoldTimer && holdRemainSec <= 0
  const holdUrgent = showHoldTimer && !holdDone && holdRemainSec <= 60
  const holdPct =
    holdTotalSec > 0
      ? Math.max(0, Math.min(100, (holdRemainSec / holdTotalSec) * 100))
      : 0

  return (
    <aside className="simple-board" aria-label="売買サイン">
      {/* Status pin: WAIT/BUY/SELL must stay visible — never clipped by the rail. */}
      <div className={`simple-hero tone-${tone}`}>
        <p className="simple-kicker">
          {pair.id === 'USDJPY'
            ? `${pair.label} · ラボ・ドンチャン`
            : `${pair.label} · 監視のみ`}
        </p>
        <div className="simple-action-row" aria-label="売値・サイン・買値">
          <div className="simple-quote-flank bid">
            <span className="simple-quote-label">売値</span>
            <strong className="simple-quote-num">{bid}</strong>
          </div>
          <p className={`simple-action ${actionClass}`}>
            {inPosition ? '建玉中' : signal.label}
          </p>
          <div className="simple-quote-flank ask">
            <span className="simple-quote-label">買値</span>
            <strong className="simple-quote-num">{ask}</strong>
          </div>
        </div>
        {showHoldTimer && (
          <div
            className={`lab-timer${holdUrgent ? ' urgent' : ''}${holdDone ? ' done' : ''}`}
            role="timer"
            aria-label={`保有タイマー（${holdMin}分） 残り${formatMmSs(holdRemainSec)}`}
          >
            <div className="lab-timer-head">
              <span>保有タイマー（{holdMin}分）</span>
              <strong>{holdDone ? '時間切れ' : formatMmSs(holdRemainSec)}</strong>
            </div>
            <div className="lab-timer-bar" aria-hidden>
              <i style={{ width: `${holdPct}%` }} />
            </div>
            {!holdDone && (
              <p className="lab-timer-until">
                まで {hhmmJst(holdExitBy!)} 手仕舞い
              </p>
            )}
          </div>
        )}
        {(changeText || spreadLabel || showBar) && (
          <p className="simple-quote-meta">
            {changeText != null && (
              <span className={changeUp ? 'up' : 'down'}>{changeText}</span>
            )}
            {spreadLabel != null && <span>スプレッド {spreadLabel}</span>}
            {showBar && (
              <span title={`いまの足の経過秒（全${barSeconds}秒）`}>
                足 {elapsed}/{barSeconds} · 残{remain}s
              </span>
            )}
          </p>
        )}
        {!inPosition && signal.track === 'lab' && (
          <p className="entry-progress-note" aria-label="ドンチャン状態">
            {signal.reason}
          </p>
        )}
        {!inPosition && signal.track !== 'lab' && signal.progress && (
          <div className="entry-progress" aria-label="エントリー進捗">
            <div className="entry-progress-row">
              <span className="entry-progress-side buy">買い</span>
              <div className="entry-progress-bar" aria-hidden>
                <div
                  className="entry-progress-fill buy"
                  style={{ width: `${signal.progress.buy.pct}%` }}
                />
              </div>
              <span className="entry-progress-pct buy">
                {signal.progress.buy.pct}%
              </span>
            </div>
            <div className="entry-progress-row">
              <span className="entry-progress-side sell">売り</span>
              <div className="entry-progress-bar" aria-hidden>
                <div
                  className="entry-progress-fill sell"
                  style={{ width: `${signal.progress.sell.pct}%` }}
                />
              </div>
              <span className="entry-progress-pct sell">
                {signal.progress.sell.pct}%
              </span>
            </div>
            <p className="entry-progress-note">
              {signal.progress.enterReady
                ? '100% · 条件が揃った · エントリー可'
                : signal.progress.leading
                  ? `${signal.progress.leading === 'BUY' ? '買い' : '売り'}寄り · 残り ${
                      (signal.progress.leading === 'BUY'
                        ? signal.progress.buy.missing
                        : signal.progress.sell.missing
                      )
                        .slice(0, 3)
                        .join(' · ') || '—'
                    }`
                  : '進捗はゲート達成率 · 100%のみエントリー'}
            </p>
          </div>
        )}
        {inPosition && openPips != null && (
          <p className={`simple-open-pips ${openPips >= 0 ? 'up' : 'down'}`}>
            建玉 {openPips >= 0 ? '+' : ''}
            {openPips.toFixed(1)}p
          </p>
        )}
        {inPosition && openLevels && (
          <div className="simple-open-levels" aria-label="利確ロスカット">
            <p>
              建値 <strong>{openLevels.entry.toFixed(pair.digits)}</strong>
            </p>
            <p className="up">
              利確 <strong>{openLevels.tp.toFixed(pair.digits)}</strong>
              <span> +{openLevels.tpPips}p</span>
            </p>
            <p className={openLevels.beArmed ? 'be' : 'down'}>
              ロスカット <strong>{openLevels.sl.toFixed(pair.digits)}</strong>
              <span>
                {openLevels.beArmed
                  ? ` 建値+${SIMPLE.beLockPips}p`
                  : ` −${openLevels.slPips}p`}
              </span>
            </p>
          </div>
        )}
        {showGrade && (
          <p className={`simple-grade grade-${signal.grade.toLowerCase()}`}>
            {signal.prime ? '強' : '標準'} {signal.grade}
            <span className="simple-grade-score"> · {signal.quality}</span>
          </p>
        )}
        {signal.entryPrice != null &&
          (signal.action === 'READY_BUY' ||
            signal.action === 'READY_SELL' ||
            signal.action === 'BUY' ||
            signal.action === 'SELL') && (
            <div
              className={`ready-levels ${
                signal.action === 'READY_BUY' || signal.action === 'BUY'
                  ? 'levels-buy'
                  : 'levels-sell'
              }`}
              aria-label="建値・利確・損切"
            >
              <p className="ready-entry">
                <span className="ready-entry-label">
                  {signal.action === 'READY_BUY'
                    ? '買い目安'
                    : signal.action === 'READY_SELL'
                      ? '売り目安'
                      : signal.action === 'BUY'
                        ? '建値'
                        : '建値'}
                </span>
                <span className="ready-entry-num">
                  {signal.entryPrice.toFixed(pair.digits)}
                </span>
              </p>
              {signal.takeProfitPrice != null && (
                <p className="ready-tp">
                  <span>利確（決済）</span>
                  <strong>{signal.takeProfitPrice.toFixed(pair.digits)}</strong>
                  <em>+{signal.tpPips}p</em>
                </p>
              )}
              {signal.stopPrice != null && (
                <p className="ready-sl">
                  <span>損切</span>
                  <strong>{signal.stopPrice.toFixed(pair.digits)}</strong>
                  <em>−{signal.slPips}p</em>
                </p>
              )}
              {signal.trailDistancePips != null &&
                (signal.action === 'READY_BUY' ||
                  signal.action === 'READY_SELL') && (
                  <p className="ready-sltp">
                    UTまで あと {signal.trailDistancePips.toFixed(1)}p
                  </p>
                )}
            </div>
          )}
        <p className="simple-reason">{signal.reason}</p>
      </div>

      <div className="simple-board-body">
        {signal.layers.length > 0 && (
          <ul className="ind-layers" aria-label="インジケータ状態">
            {signal.layers.map((layer) => (
              <li
                key={layer.id}
                className={`ind-layer bias-${layer.bias} ${layer.ok ? 'ok' : 'off'}`}
              >
                <span className="ind-name">{layer.name}</span>
                <span className="ind-detail">{layer.detail}</span>
              </li>
            ))}
          </ul>
        )}

        <p className="simple-risk">
          {pair.id === 'USDJPY' ? (
            <>
              リスク SL{LAB_DONCHIAN_SPEC.sl}/TP{LAB_DONCHIAN_SPEC.tp}{' '}
              {unitLabel(pair)}
              （ドンチャンロック · hold{LAB_DONCHIAN_SPEC.hold} · BE+
              {LAB_DONCHIAN_SPEC.beTrig}/+{LAB_DONCHIAN_SPEC.beLock}）
            </>
          ) : (
            <>監視のみ · ライブエントリーはドル円ドンチャン</>
          )}
          {signal.sessionLabel ? ` · ${signal.sessionLabel}` : ''}
        </p>
        {pair.id === 'USDJPY' && (
          <p className="simple-meta">
            スプレッド見積 {LAB_DONCHIAN_SPEC.spreadPips.toFixed(2)}p · N
            {LAB_DONCHIAN_SPEC.n} · ATR≥{LAB_DONCHIAN_SPEC.atrMin} · cool
            {LAB_DONCHIAN_SPEC.cool}
            {LAB_DONCHIAN_SPEC.dayLossCap != null
              ? ` · 日次−${LAB_DONCHIAN_SPEC.dayLossCap}p停止`
              : ''}
          </p>
        )}

        <ol className="simple-howto">
          <li>
            ライブはドル円ドンチャン固定 · SL{LAB_DONCHIAN_SPEC.sl}/TP
            {LAB_DONCHIAN_SPEC.tp} · hold{LAB_DONCHIAN_SPEC.hold}分
          </li>
          <li>
            接近≤{LAB_DONCHIAN_SPEC.standbyPips}pで待機 · 日次−
            {LAB_DONCHIAN_SPEC.dayLossCap ?? '—'}pで停止 · 枚数は運用裁量
          </li>
          <li>買い値・売り値はチャート上余白に表示</li>
          <li>建玉中は上部に±pips · 切ったらリセット</li>
          <li>通貨強弱グラフからチャート切替（エントリーはドル円のみ）</li>
          <li>関連チャートは右レール（関連時のみ）</li>
        </ol>
      </div>
    </aside>
  )
}
