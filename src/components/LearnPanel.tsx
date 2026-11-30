import {
  modeLabel,
  type BrainState,
  type TraderMode,
} from '../lib/traderBrain'
import {
  exportJournalJson,
  type JournalEntry,
} from '../lib/tradeJournal'
import { toJstParts } from '../lib/jstTime'

function jstShort(ms: number): string {
  const p = toJstParts(Math.floor(ms / 1000))
  return `${p.m}/${p.day} ${p.h}:${p.min}`
}

interface Props {
  brain: BrainState
  atrPips: number
  journal?: JournalEntry[]
  onReset?: () => void
  onClearJournal?: () => void
}

const MODE_HINT: Record<TraderMode, string> = {
  attack: '好調時のみクール短縮 · SLは緩めない',
  normal: 'Peak Drive 基準で学習中',
  defend: '連敗・低ボラ時は厳選して生存優先',
  pause: '負けが込んだら休場し、条件を立て直す',
}

function downloadJournal(entries: JournalEntry[]) {
  const blob = new Blob([exportJournalJson(entries)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `kehai-learn-journal-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

/** Self-learning trader status — honest: edge-seeking, not guaranteed wins. */
export function LearnPanel({
  brain,
  atrPips,
  journal = [],
  onReset,
  onClearJournal,
}: Props) {
  const p = brain.policy
  const recent = [...journal].reverse().slice(0, 12)

  return (
    <section className="learn-panel" aria-label="自立学習トレーダー">
      <div className="learn-head">
        <h2>自立トレーダー</h2>
        <span className={`learn-mode mode-${p.mode}`}>{modeLabel(p.mode)}</span>
      </div>
      <p className="learn-lead">
        Peak シグナルは固定 · 学習は休場・日次上限・BE のリスク制御のみ（常勝ではない）
      </p>
      <p className="learn-lesson">{p.lesson}</p>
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
            : 'なし'}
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
      <div className="learn-actions">
        <button
          type="button"
          className="learn-reset"
          disabled={journal.length === 0}
          onClick={() => downloadJournal(journal)}
        >
          ジャーナル書き出し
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
