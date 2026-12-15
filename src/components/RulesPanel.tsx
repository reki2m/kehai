import { SESSION_PROFILES } from '../lib/apex'
import { brokerSpreadPips } from '../lib/filters'
import { LAB_DONCHIAN_SPEC } from '../lib/labDonchian'
import { LIVE_STRATEGY_LABEL, liveStrategySummary } from '../lib/strategyLive'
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
  const dayCap = LAB_DONCHIAN_SPEC.dayLossCap
  return (
    <section
      className={`rules-panel${compact ? ' rules-panel-compact' : ''}`}
      aria-label="ルール"
    >
      <h2>ルール</h2>
      <p className="rules-lead">
        完成形: {LIVE_STRATEGY_LABEL}がライブ通知 · Peakは研究板のみ（通知オフ）·
        スプレッドGMO想定 · 常勝保証なし
      </p>
      <ol className="rules-list">
        <li>
          <strong>目標</strong>
          <span>
            月70–100p · 約5.6本/日帯 · holdout検証済みの{LIVE_STRATEGY_LABEL}
            のみ採用 · 他銘柄（ユロ円・ユロドル・ポンド円など）は同帯に届かず非採用
          </span>
        </li>
        <li>
          <strong>サイン（ライブ）</strong>
          <span>
            {liveStrategySummary()} · チャネル接近≤{LAB_DONCHIAN_SPEC.standbyPips}
            pで待機アナウンス · 確定後に成行案内
          </span>
        </li>
        <li>
          <strong>決済</strong>
          <span>
            SL{LAB_DONCHIAN_SPEC.sl}/TP{LAB_DONCHIAN_SPEC.tp} · 保有
            {LAB_DONCHIAN_SPEC.hold}分 · +{LAB_DONCHIAN_SPEC.beTrig}pで建値+
            {LAB_DONCHIAN_SPEC.beLock}p
            {dayCap != null ? ` · 日次−${dayCap}pで停止` : ''}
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
            本日ネット−{dayCap ?? SIMPLE.dailyLossCapPips}pで新規停止（ラボ仕様）
          </span>
        </li>
        <li>
          <strong>操作</strong>
          <span>
            ラボ影のドンチャンサインに従う · Peak机上GOは通知オフ ·
            決済は途中可 · 取り消しは成績に載せない
          </span>
        </li>
        <li>
          <strong>成績</strong>
          <span>
            ラボ影が本番ロジック · Peak机上GOの仮想追跡は参考残置 ·
            実エントリー分は併記
          </span>
        </li>
        <li>
          <strong>ガード</strong>
          <span>
            レート鮮度（30秒超で新規停止）· ニュース±30分 · スプレッドGMO想定
            （ドル円{brokerSpreadPips('USDJPY')} / ユロ円
            {brokerSpreadPips('EURJPY')} / 豪ドル円
            {brokerSpreadPips('AUDJPY')} / ユロドル
            {brokerSpreadPips('EURUSD')}）· 急変凍結 · 日次ロス上限
          </span>
        </li>
        <li>
          <strong>関連チャート</strong>
          <span>
            ナス／SOX含む監視は常時 · チャートは関連時のみ ·
            ピークの下はティック一覧のみ（ボードを覆わない）
          </span>
        </li>
        <li>
          <strong>複合監視</strong>
          <span>
            UT×スーパートレンド×スクイーズ等の票読みは参考 · ライブエントリーには使わない
          </span>
        </li>
        <li>
          <strong>旧Peak研究板</strong>
          <span>
            5銘柄Peakスキャンは残置だが音声/Discordは出さない（
            {SIMPLE.slPips}/{SIMPLE.tpPips}基準）
          </span>
        </li>
        {sessions.map((s) => (
          <li key={s.id}>
            <strong>{s.labelJa}</strong>
            <span>
              {s.jst} · セッション帯の参考（ライブはプリンシパル時間ゲート）
            </span>
          </li>
        ))}
        <li>
          <strong>出典</strong>
          <span>holdoutロック Donchian · {SIMPLE.sources.join(' / ')}</span>
        </li>
      </ol>
    </section>
  )
}
