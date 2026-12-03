import { SESSION_PROFILES } from '../lib/apex'
import { brokerSpreadPips } from '../lib/filters'
import { SIMPLE } from '../lib/simpleSignal'

interface Props {
  /** Slim copy for the desk-strip fill column (約定ログの下). */
  compact?: boolean
}

export function RulesPanel({ compact = false }: Props) {
  const sessions = [
    SESSION_PROFILES.tokyo,
    SESSION_PROFILES.london,
    SESSION_PROFILES.ny,
  ]
  return (
    <section
      className={`rules-panel${compact ? ' rules-panel-compact' : ''}`}
      aria-label="ルール"
    >
      <h2>ルール</h2>
      <p className="rules-lead">
        Peak Drive 手動デスク · スプレッドは銘柄別GMO想定（0.2はドル円のみ）·
        学習はリスク制御のみ · 常勝保証なし
      </p>
      <ol className="rules-list">
        <li>
          <strong>目標</strong>
          <span>
            Heavy {SIMPLE.lots}枚 · Peak品質のみ · EV +
            {SIMPLE.verified.evPips}p · 日次約+{SIMPLE.verified.dailyPips}p（約
            {Math.round(SIMPLE.verified.yenDailyApprox / 10000)}万円）·
            対象はドル円（Peak固定）＋他4銘柄は銘柄別ロック ·
            推奨板から手動でチャート切替
          </span>
        </li>
        <li>
          <strong>サイン</strong>
          <span>
            UTフリップ + SSL + WT + DI + RSI · ADX≥{SIMPLE.adxMin}/
            {SIMPLE.adxPrime} · cool{SIMPLE.entryCooldownBars} · ATR≥
            {SIMPLE.minAtrPips}p · 進捗100%のみエントリー
          </span>
        </li>
        <li>
          <strong>決済（ATR連動）</strong>
          <span>
            基準はドル円 Peak SL{SIMPLE.slPips}/TP{SIMPLE.tpPips}（ATR≈2.0）·
            他銘柄はボラで {SIMPLE.slMin}–{SIMPLE.slMax} / RR{SIMPLE.tpRr} に伸縮 ·
            GO時は建値・利確・損切を価格表示 · 最大{SIMPLE.maxHoldBars}本 ·
            +BEで建値+{SIMPLE.beLockPips}pロック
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
            本日ネット−{SIMPLE.dailyLossCapPips}pで新規停止（1R · 約
            {(SIMPLE.dailyLossCapPips * SIMPLE.yenPerPip) / 10000}
            万円）
          </span>
        </li>
        <li>
          <strong>操作</strong>
          <span>
            自立トレーダー欄に 待機→READY→GO→参加中 を点灯表示 ·
            GOは自動記録（OFFなら手動エントリー）· 決済は途中可 · 取り消しは成績に載せない ·
            連動GOは1本 · SL/TP/時間切れも自動記録 </span>
        </li>
        <li>
          <strong>成績</strong>
          <span>
            本日・本月・通算はエントリー不問（全GOを仮想トレードで追跡・GMOスプレッド控除後）·
            実エントリー分は併記 · ラボはUSDJPYドンチャン逆張りを影で検証
          </span>
        </li>
        <li>
          <strong>ガード</strong>
          <span>
            レート鮮度（30秒超で新規停止）· ニュース±30分 · スプレッドGMO想定
            （ドル円{brokerSpreadPips('USDJPY')} / ユロ円
            {brokerSpreadPips('EURJPY')} / 豪ドル円
            {brokerSpreadPips('AUDJPY')} / ユロドル
            {brokerSpreadPips('EURUSD')}）· 急変凍結 · 日次ロス上限 · 学習休場
          </span>
        </li>
        <li>
          <strong>関連チャート</strong>
          <span>
            ナス／SOX含む監視は常時 · チャートは関連時のみ ·
            Peak下はティック一覧のみ（ボードを覆わない）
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
