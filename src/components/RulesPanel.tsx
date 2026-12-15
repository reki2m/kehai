import { SESSION_PROFILES } from '../lib/apex'
import { brokerSpreadPips } from '../lib/filters'
import { LAB_DONCHIAN_SPEC } from '../lib/labDonchian'
import { LAB_AUTO_ORDER } from '../lib/labBroker'
import { labProductPillars, labProductRulesLead } from '../lib/labProduct'
import { labProductionFleet } from '../lib/labPairFleet'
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
  const prodLabels = labProductionFleet()
    .map((s) => s.label)
    .join(' · ')
  const pillars = labProductPillars()
  return (
    <section
      className={`rules-panel${compact ? ' rules-panel-compact' : ''}`}
      aria-label="ルール"
    >
      <h2>ルール</h2>
      <p className="rules-lead">{labProductRulesLead()}</p>
      <ol className="rules-list">
        <li>
          <strong>目標</strong>
          <span>
            月70–100p帯 · ライブは{LIVE_STRATEGY_LABEL} · ラボ本番掲載:{' '}
            {prodLabels} · 不合格は研究のまま
          </span>
        </li>
        {!compact && (
          <li>
            <strong>運用プロダクト</strong>
            <span>{pillars.join(' · ')}</span>
          </li>
        )}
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
            SL{LAB_DONCHIAN_SPEC.sl}/TP{LAB_DONCHIAN_SPEC.tp}（帯内進化可・再監査必須）·
            保有{LAB_DONCHIAN_SPEC.hold}分 · +{LAB_DONCHIAN_SPEC.beTrig}pで建値+
            {LAB_DONCHIAN_SPEC.beLock}p
            {dayCap != null ? ` · 日次−${dayCap}pで停止` : ''}
          </span>
        </li>
        <li>
          <strong>約定ズレ</strong>
          <span>
            週次で影との差を点検 · 遅延/スベリ/時間切れ後を分解 ·
            平均スベリが重い日は守勢
          </span>
        </li>
        <li>
          <strong>日次ロス上限</strong>
          <span>
            本日ネット−{dayCap ?? SIMPLE.dailyLossCapPips}pで新規停止（学習で締まることあり）
          </span>
        </li>
        <li>
          <strong>操作</strong>
          <span>
            平日は毎朝チェック → サイン · GMOは手動成行が本線（プロキシは任意・自動
            {LAB_AUTO_ORDER ? 'ON' : 'オフ'}）· Peak通知オフ
          </span>
        </li>
        <li>
          <strong>成績</strong>
          <span>
            影が研究真理 · ジャーナルが実約定 · 週末1画面で差分レビュー ·
            ファイルバックアップ本線（クラウド任意）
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
