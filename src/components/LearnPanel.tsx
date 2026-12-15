import {
  modeLabel,
  type BrainState,
  type TraderMode,
} from '../lib/traderBrain'
import {
  exportJournalCsv,
  exportJournalJson,
  type JournalEntry,
} from '../lib/tradeJournal'
import { toJstParts } from '../lib/jstTime'
import type { WeekRollup } from '../lib/sessionStats'
import type { PairId } from '../lib/pairs'
import {
  parseLearnExport,
  type LearnExport,
} from '../lib/learnExport'
import type { EntryBoardModel } from '../lib/entryBoard'
import { EntryBoard } from './EntryBoard'
import {
  LAB_DONCHIAN_SPEC,
  labStandby,
  type DonchianRun,
} from '../lib/labDonchian'

function jstShort(ms: number): string {
  const p = toJstParts(Math.floor(ms / 1000))
  return `${p.m}/${p.day} ${p.h}:${p.min}`
}

interface Props {
  brain: BrainState
  atrPips: number
  journal?: JournalEntry[]
  week?: { thisWeek: WeekRollup; prevWeek: WeekRollup }
  /** Manual entry board (fill recording). Optional when lab card is shown. */
  board?: EntryBoardModel | null
  /** Live lab Donchian run — primary status for this panel. */
  labLive?: DonchianRun | null
  labLagSec?: number | null
  autoRecord?: boolean
  onToggleAuto?: () => void
  onSelectPair?: (id: PairId) => void
  onEntry?: () => void
  onExit?: () => void
  onCancel?: () => void
  onReset?: () => void
  onClearJournal?: () => void
  onAddNote?: (text: string) => void
  onExportAll?: () => void
  onImportAll?: (data: LearnExport) => void
}

const MODE_HINT: Record<TraderMode, string> = {
  attack: '好調時のみ BE 早め · SLはラボ固定のまま',
  normal: 'ドル円ドンチャン基準 · 学習はリスク制御のみ',
  defend: '連敗・低ボラ時は日次キャップ厳格',
  pause: '負けが込んだら休場し、条件を立て直す',
}

const spec = LAB_DONCHIAN_SPEC

function downloadBlob(content: string, name: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

function fmtWeek(w: WeekRollup): string {
  const sign = w.netPips >= 0 ? '+' : ''
  return `${sign}${w.netPips}p · ${w.trades}本 · 勝率${w.winRate}% · ズレ${w.avgSlip}p`
}

function signed(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}`
}

function px(n: number | null | undefined): string {
  return n == null || !Number.isFinite(n) ? '—' : n.toFixed(3)
}

type LabPhase = 'HOLD' | 'GO' | 'STANDBY' | 'WAIT' | 'GATE'

function labPhase(live: DonchianRun | null | undefined): {
  phase: LabPhase
  headline: string
  detail: string
  side: 'BUY' | 'SELL' | null
  pips: number | null
} {
  if (!live) {
    return {
      phase: 'WAIT',
      headline: 'ラボ待機',
      detail: 'ドル円フィード取得中…',
      side: null,
      pips: null,
    }
  }
  if (live.open) {
    return {
      phase: 'HOLD',
      headline: `影ポジ ${live.open.side}`,
      detail: `保有${live.open.barsHeld}本 · 残${live.open.barsLeft} · ${live.open.beArmed ? 'BE済' : 'BE未'}`,
      side: live.open.side,
      pips: live.open.floatingPips,
    }
  }
  if (live.pending) {
    return {
      phase: 'GO',
      headline: `サイン ${live.pending.side}`,
      detail: `次足始値で影エントリー · 建値目安 ${px(live.pending.refPrice)}`,
      side: live.pending.side,
      pips: null,
    }
  }
  const sb = labStandby(live, spec)
  if (sb) {
    return {
      phase: 'STANDBY',
      headline: `接近 ${sb.side}`,
      detail: `チャネルまで残り ${sb.remainPips.toFixed(1)}p（≤${spec.standbyPips}pで待機）`,
      side: sb.side,
      pips: sb.remainPips,
    }
  }
  const st = live.status
  if (!st.atrOk || !st.hourOk || !st.sessionOk) {
    const miss = [
      !st.atrOk ? `ATR<${spec.atrMin}` : null,
      !st.hourOk ? '除外UTC時' : null,
      !st.sessionOk ? '時間外' : null,
    ].filter(Boolean)
    return {
      phase: 'GATE',
      headline: 'ゲート停止',
      detail: miss.join(' · ') || '条件待ち',
      side: null,
      pips: null,
    }
  }
  const nearer =
    st.toBuyPips != null && st.toSellPips != null
      ? st.toBuyPips <= st.toSellPips
        ? { side: 'BUY' as const, p: st.toBuyPips }
        : { side: 'SELL' as const, p: st.toSellPips }
      : st.toBuyPips != null
        ? { side: 'BUY' as const, p: st.toBuyPips }
        : st.toSellPips != null
          ? { side: 'SELL' as const, p: st.toSellPips }
          : null
  return {
    phase: 'WAIT',
    headline: 'チャネル監視',
    detail: nearer
      ? `${nearer.side}まで ${nearer.p.toFixed(1)}p · ATR ${signed(st.atrPips, 2)}`
      : `ATR ${signed(st.atrPips, 2)} · ゲートOK`,
    side: nearer?.side ?? null,
    pips: nearer?.p ?? null,
  }
}

/** Self-learning desk — lab Donchian lock + fill journal (not Peak Drive). */
export function LearnPanel({
  brain,
  atrPips,
  journal = [],
  week,
  board = null,
  labLive = null,
  labLagSec = null,
  autoRecord = true,
  onToggleAuto,
  onSelectPair,
  onEntry,
  onExit,
  onCancel,
  onReset,
  onClearJournal,
  onAddNote,
  onExportAll,
  onImportAll,
}: Props) {
  const p = brain.policy
  const recent = [...journal].reverse().slice(0, 16)
  const lab = labPhase(labLive)
  const showManualBoard = Boolean(board && board.phase === 'HOLD')

  return (
    <section className="learn-panel" aria-label="自立学習トレーダー">
      <div className="learn-head">
        <h2>自立トレーダー</h2>
        <span className={`learn-mode mode-${p.mode}`}>{modeLabel(p.mode)}</span>
      </div>

      <div
        className={`learn-lab-card ph-${lab.phase.toLowerCase()}${lab.side ? ` side-${lab.side.toLowerCase()}` : ''}`}
        aria-label="ラボドンチャン状態"
      >
        <header className="learn-lab-head">
          <strong>{lab.headline}</strong>
          <span className="learn-lab-tag">ドル円 · 影</span>
          {labLagSec != null && (
            <em title="ライブ足の遅延">遅延{labLagSec}s</em>
          )}
        </header>
        <p
          className={`learn-lab-pips${lab.phase === 'HOLD' && (lab.pips ?? 0) !== 0 ? ((lab.pips ?? 0) > 0 ? ' up' : ' down') : ''}`}
        >
          {lab.phase === 'HOLD'
            ? `${signed(lab.pips)}p`
            : lab.phase === 'STANDBY' || lab.phase === 'WAIT'
              ? lab.pips != null
                ? `残り ${lab.pips.toFixed(1)}p`
                : '—'
              : lab.phase === 'GO'
                ? lab.side ?? 'GO'
                : '—'}
        </p>
        <p className="learn-lab-detail">{lab.detail}</p>
        {labLive?.open && (
          <dl className="learn-lab-levels">
            <div>
              <dt>建値</dt>
              <dd>{px(labLive.open.entry)}</dd>
            </div>
            <div className="stop">
              <dt>損切</dt>
              <dd>{px(labLive.open.stop)}</dd>
            </div>
            <div className="take">
              <dt>利確</dt>
              <dd>{px(labLive.open.target)}</dd>
            </div>
          </dl>
        )}
        {labLive?.pending && (
          <dl className="learn-lab-levels">
            <div>
              <dt>目安</dt>
              <dd>{px(labLive.pending.refPrice)}</dd>
            </div>
            <div className="stop">
              <dt>損切</dt>
              <dd>{px(labLive.pending.stop)}</dd>
            </div>
            <div className="take">
              <dt>利確</dt>
              <dd>{px(labLive.pending.target)}</dd>
            </div>
          </dl>
        )}
      </div>

      {showManualBoard && board && (
        <EntryBoard
          model={board}
          autoRecord={autoRecord}
          onToggleAuto={() => onToggleAuto?.()}
          onSelectPair={(id) => onSelectPair?.(id)}
          onEntry={() => onEntry?.()}
          onExit={() => onExit?.()}
          onCancel={() => onCancel?.()}
        />
      )}

      <p className="learn-lead">
        ライブはドル円ドンチャン固定 · 学習は休場・日次上限・BE のみ（常勝ではない）
      </p>
      <p className="learn-lesson">{p.lesson}</p>

      {week && (
        <ul className="learn-week" aria-label="週次レビュー">
          <li>
            <span>今週</span>
            <strong className={week.thisWeek.netPips >= 0 ? 'up' : 'down'}>
              {fmtWeek(week.thisWeek)}
            </strong>
          </li>
          <li>
            <span>先週</span>
            <strong className={week.prevWeek.netPips >= 0 ? 'up' : 'down'}>
              {fmtWeek(week.prevWeek)}
            </strong>
          </li>
        </ul>
      )}
      <ul className="learn-stats">
        <li>
          <span>直近ネット</span>
          <strong className={p.rollingNet >= 0 ? 'up' : 'down'}>
            {p.rollingNet >= 0 ? '+' : ''}
            {p.rollingNet}p
          </strong>
        </li>
        <li>
          <span>直近勝率</span>
          <strong>{p.rollingWr}%</strong>
        </li>
        <li>
          <span>学習トレード</span>
          <strong>{p.tradesLearned}</strong>
        </li>
        <li>
          <span>ATR</span>
          <strong>{atrPips > 0 ? atrPips.toFixed(2) : '—'}p</strong>
        </li>
        <li>
          <span>ジャーナル</span>
          <strong>{journal.length}</strong>
        </li>
      </ul>
      <ul className="learn-policy" aria-label="ラボロック">
        <li>
          ドンチャン N{spec.n} · ATR≥{spec.atrMin} · cool{spec.cool} · 除外UTC{' '}
          {spec.excludeUtcHours.join('/')}
        </li>
        <li>
          SL{spec.sl}/TP{spec.tp} · hold{spec.hold}分 · BE+{spec.beTrig}/+
          {spec.beLock} · 日次−{spec.dayLossCap ?? '—'}p
        </li>
        <li>接近待機 ≤{spec.standbyPips}p · スプレッド{spec.spreadPips}p · ドル円のみ</li>
        <li>
          自動停止帯:{' '}
          {p.autoDisabledSessions.length
            ? p.autoDisabledSessions.join(' · ')
            : 'なし（弱い帯は提案のみ）'}
        </li>
      </ul>
      <p className="learn-hint">{MODE_HINT[p.mode]}</p>
      {recent.length > 0 && (
        <ol className="learn-journal" aria-label="実トレード学習ログ">
          {recent.map((e) => (
            <li key={e.id} className={`j-${e.kind}`}>
              <time dateTime={new Date(e.at).toISOString()}>
                {jstShort(e.at)}
              </time>
              <span>{e.text}</span>
            </li>
          ))}
        </ol>
      )}
      {onAddNote && (
        <form
          className="learn-note"
          onSubmit={(ev) => {
            ev.preventDefault()
            const fd = new FormData(ev.currentTarget)
            const text = String(fd.get('note') ?? '').trim()
            if (!text) return
            onAddNote(text)
            ev.currentTarget.reset()
          }}
        >
          <input name="note" type="text" placeholder="運用メモを残す" maxLength={200} />
          <button type="submit" className="learn-reset">
            メモ
          </button>
        </form>
      )}
      {(onExportAll || onImportAll) && (
        <div className="learn-actions" aria-label="本体連携">
          {onExportAll && (
            <button type="button" className="learn-reset" onClick={onExportAll}>
              本体へ書き出し
            </button>
          )}
          {onImportAll && (
            <label className="learn-reset learn-import" htmlFor="learn-export-file">
              本体から読み込み
              <input
                id="learn-export-file"
                type="file"
                accept="application/json,.json"
                hidden
                onChange={async (ev) => {
                  const f = ev.target.files?.[0]
                  ev.target.value = ''
                  if (!f) return
                  const text = await f.text()
                  const parsed = parseLearnExport(text)
                  if (!parsed.ok) {
                    window.alert(`読み込めません: ${parsed.reason}`)
                    return
                  }
                  if (
                    !window.confirm(
                      `書き出し (${parsed.data.exportedAt.slice(0, 10)}) で上書きしますか？`,
                    )
                  ) {
                    return
                  }
                  onImportAll(parsed.data)
                }}
              />
            </label>
          )}
          <p className="learn-sync-note">
            書き出し→リポジトリ `backtest/out/learn_export.json` へ · summarizeで集計
          </p>
        </div>
      )}
      <div className="learn-actions">
        <button
          type="button"
          className="learn-reset"
          disabled={journal.length === 0}
          onClick={() =>
            downloadBlob(
              exportJournalJson(journal),
              `kehai-learn-journal-${new Date().toISOString().slice(0, 10)}.json`,
              'application/json',
            )
          }
        >
          JSON書き出し
        </button>
        <button
          type="button"
          className="learn-reset"
          disabled={journal.length === 0}
          onClick={() =>
            downloadBlob(
              exportJournalCsv(journal),
              `kehai-learn-journal-${new Date().toISOString().slice(0, 10)}.csv`,
              'text/csv',
            )
          }
        >
          CSV書き出し
        </button>
        {onClearJournal && (
          <button type="button" className="learn-reset" onClick={onClearJournal}>
            ジャーナル消去
          </button>
        )}
        {onReset && (
          <button type="button" className="learn-reset" onClick={onReset}>
            学習をリセット
          </button>
        )}
      </div>
    </section>
  )
}
