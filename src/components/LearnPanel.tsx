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

function jstShort(ms: number): string {
  const p = toJstParts(Math.floor(ms / 1000))
  return `${p.m}/${p.day} ${p.h}:${p.min}`
}

interface Props {
  brain: BrainState
  atrPips: number
  journal?: JournalEntry[]
  week?: { thisWeek: WeekRollup; prevWeek: WeekRollup }
  /** 現在のエントリーサイン（待機→準備→エントリー→参加中）. */
  board?: EntryBoardModel | null
  autoRecord?: boolean
  onToggleAuto?: () => void
  onSelectPair?: (id: PairId) => void
  onEntry?: () => void
  onExit?: () => void
  onCancel?: () => void
  onReset?: () => void
  onClearJournal?: () => void
  onAddNote?: (text: string) => void
  /** 本体連携: brain+journal+stats を1ファイルで書き出す. */
  onExportAll?: () => void
  /** 本体連携: 書き出しJSONを読み込んで状態を復元する. */
  onImportAll?: (data: LearnExport) => void
}

const MODE_HINT: Record<TraderMode, string> = {
  attack: '好調時のみ BE 早め · SLは緩めない',
  normal: 'Peak Drive 基準で学習中',
  defend: '連敗・低ボラ時は日次キャップ厳格',
  pause: '負けが込んだら休場し、条件を立て直す',
}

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

/** Self-learning trader status — honest: edge-seeking, not guaranteed wins. */
export function LearnPanel({
  brain,
  atrPips,
  journal = [],
  week,
  board = null,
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

  return (
    <section className="learn-panel" aria-label="自立学習トレーダー">
      <div className="learn-head">
        <h2>自立トレーダー</h2>
        <span className={`learn-mode mode-${p.mode}`}>{modeLabel(p.mode)}</span>
      </div>
      {board && (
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
        Peak シグナルは固定 · 学習は休場・日次上限・BE のリスク制御のみ（常勝ではない）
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
      <ul className="learn-policy">
        <li>
          ADX ≥{p.adxMin}/{p.adxPrime} · cool{p.entryCooldownBars} · hold
          {p.maxHoldBars}
        </li>
        <li>
          SL{p.slPips}/TP{p.tpPips} · BE+{p.beTriggerPips}/+{p.beLockPips} ·
          日次−{p.dailyLossCapPips}p
        </li>
        <li>
          自動停止帯:{' '}
          {p.autoDisabledSessions.length
            ? p.autoDisabledSessions.join(' · ')
            : 'なし（弱い帯は提案のみ）'}
        </li>
        <li>
          銘柄推奨下げ:{' '}
          {(p.softAvoidPairs ?? []).length
            ? (p.softAvoidPairs ?? []).join(' · ')
            : 'なし（弱い銘柄は推奨ダウン）'}
        </li>
        <li>デスク本数目安: 5×1.6≈8（連動GOは1本・上限~10）</li>
        <li>SL/TP: ATR連動（基準ATR2→12/24 · 8–16）</li>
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
