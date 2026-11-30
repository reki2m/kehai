import { SESSION_PROFILES } from '../lib/apex'
import { BROKER_SPREAD_PIPS, MAX_ENTRY_SPREAD_PIPS } from '../lib/filters'
import { SIMPLE } from '../lib/simpleSignal'

export function RulesPanel() {
  const sessions = [
    SESSION_PROFILES.tokyo,
    SESSION_PROFILES.london,
    SESSION_PROFILES.ny,
  ]
  return (
    <section className="rules-panel" aria-label="ルール">
      <h2>ルール</h2>
      <p className="rules-lead">
        Peak Drive 手動デスク · 想定スプレッド {BROKER_SPREAD_PIPS}p ·
        学習はリスク制御のみ · 常勝保証なし
      </p>
      <ol className="rules-list">
        <li>
          <strong>目標</strong>
          <span>
            ベース（{SIMPLE.baseline.tradesPerDay}回 · 日次+
            {SIMPLE.baseline.dailyPips}p）超え · 実績約
            {SIMPLE.verified.tradesPerDay}回/日 · EV +{SIMPLE.verified.evPips}
            p · 日次約+{SIMPLE.verified.dailyPips}p
          </span>
        </li>
        <li>
          <strong>サイン</strong>
          <span>
            UTフリップ + SSL + WT + DI + RSI · ADX≥{SIMPLE.adxMin}/
            {SIMPLE.adxPrime}（HTFのみオフ）
          </span>
        </li>
        <li>
          <strong>決済</strong>
          <span>
            SL{SIMPLE.slPips} / TP{SIMPLE.tpPips} · 最大{SIMPLE.maxHoldBars}
            本 · +{SIMPLE.beTriggerPips}pで建値+{SIMPLE.beLockPips}pにSL引上げ ·
            上限−{SIMPLE.maxLossPips}p · 出口グリッド再探索でロック維持
          </span>
        </li>
        <li>
          <strong>約定ズレ</strong>
          <span>
            実績5本以上 · 平均≥0.35p注意 / ≥0.55p新規停止 · 弱い帯は一括停止可
          </span>
        </li>
        <li>
          <strong>日次ロス上限</strong>
          <span>
            本日ネット−{SIMPLE.dailyLossCapPips}pで新規停止（約3R · −96p放置禁止）
          </span>
        </li>
        <li>
          <strong>操作</strong>
          <span>
            エントリーした → 建玉±pips · SL/TP/時間切れで自動記録 ·
            ブローカー約定値でズレ突合 · 手動切はリセット可
          </span>
        </li>
        <li>
          <strong>ガード</strong>
          <span>
            レート鮮度（30秒超で新規停止）· ニュース±30分 · BBO警告&gt;
            {MAX_ENTRY_SPREAD_PIPS}p / 停止&gt;1.5p · 急変凍結 · 日次ロス上限 ·
            学習休場
          </span>
        </li>
        <li>
          <strong>関連チャート</strong>
          <span>
            原油・日経・ダウ・VIX・DXY・米10年・金は監視のみ（トレードしない）·
            ドル円と相関が立ったときだけ表示、関連終了で消す
          </span>
        </li>
        <li>
          <strong>Fusion監視</strong>
          <span>
            UT×SuperTrend×Squeeze×SMC×Lorentz の票読み · 5つANDは検証でPeakに負けたためエントリーには使わない
          </span>
        </li>
        <li>
          <strong>READY</strong>
          <span>
            UTまで{SIMPLE.readyPips}p以内 → 監視のみ（まだ入らない）
          </span>
        </li>
        {sessions.map((s) => (
          <li key={s.id}>
            <strong>{s.labelJa}</strong>
            <span>
              {s.jst} · UT {s.utKey}/{s.utAtr}
              {s.requireVwap ? ' · VWAP' : ''}
              {s.requireEma ? ' · EMA' : ''}
            </span>
          </li>
        ))}
        <li>
          <strong>出典</strong>
          <span>{SIMPLE.sources.join(' / ')}</span>
        </li>
      </ol>
    </section>
  )
}
