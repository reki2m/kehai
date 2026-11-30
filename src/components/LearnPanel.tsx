import {
  modeLabel,
  type BrainState,
  type TraderMode,
} from '../lib/traderBrain'

interface Props {
  brain: BrainState
  atrPips: number
  onReset?: () => void
}

const MODE_HINT: Record<TraderMode, string> = {
  attack: '好調時のみクール短縮 · SLは緩めない',
  normal: 'Peak Drive 基準で学習中',
  defend: '連敗・低ボラ時は厳選して生存優先',
  pause: '負けが込んだら休場し、条件を立て直す',
}

/** Self-learning trader status — honest: edge-seeking, not guaranteed wins. */
export function LearnPanel({ brain, atrPips, onReset }: Props) {
  const p = brain.policy
  return (
    <section className="learn-panel" aria-label="自立学習トレーダー">
      <div className="learn-head">
        <h2>自立トレーダー</h2>
        <span className={`learn-mode mode-${p.mode}`}>{modeLabel(p.mode)}</span>
      </div>
      <p className="learn-lead">
        成績と相場から Peak を自動調整 · 「常勝」ではなく生存＋期待値を上げる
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
      {brain.history.length > 0 && (
        <ol className="learn-history" aria-label="学習ログ">
          {[...brain.history]
            .reverse()
            .slice(0, 5)
            .map((h) => (
              <li key={h.at}>
                <span className={`learn-mode mode-${h.mode}`}>
                  {modeLabel(h.mode)}
                </span>
                <span>{h.lesson}</span>
              </li>
            ))}
        </ol>
      )}
      {onReset && (
        <button type="button" className="learn-reset" onClick={onReset}>
          学習をリセット
        </button>
      )}
    </section>
  )
}
