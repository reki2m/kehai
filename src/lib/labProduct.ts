/**
 * Personal ops product surface for the lab (target: solid 9 for solo use).
 * Single source for banner / rules copy — features already live in #42.
 */

import { LAB_AUTO_ORDER } from './labBroker'
import { coreAllowlistMeta } from './labCoreAllowlist'
import { buildLabDeskScorecard } from './labDeskScore'
import { LAB_HOLDOUT_FROM, LAB_HOLDOUT_MIN_MEAN_MONTH } from './labHoldoutGate'
import { labProductionFleet, labResearchFleet } from './labPairFleet'

export const LAB_PRODUCT_NAME = 'kehaiラボ運用'

export function labProductPillars(): string[] {
  const allow = coreAllowlistMeta()
  const prod = labProductionFleet()
  const research = labResearchFleet()
  const score = buildLabDeskScorecard()
  return [
    'ローカル運用が本線（ファイルバックアップ · Upstashクラウドは任意）',
    '影vs約定の週次差分（遅延・スベリ・時間切れ後）',
    `GMOは手動成行が本線（プロキシ発注は任意 · 自動${LAB_AUTO_ORDER ? 'ON' : 'オフ'}）`,
    `holdout合格のみ本番（${LAB_HOLDOUT_FROM}〜 · 月次≥${LAB_HOLDOUT_MIN_MEAN_MONTH}p）· 本番${prod.length}/研究${research.length}`,
    `帯内コア進化 · 再監査OKのみ採用（許可${allow.passedN}/${allow.tried}）· NGはロック復帰`,
    '標準フロー: 平日毎朝チェック / 土日週末レビュー',
    '2020-26全期間検証をソフト学習に反映（ロック核は不変）',
    `完成度 ${score.summaryLine}`,
  ]
}

export function labProductBanner(): string {
  const score = buildLabDeskScorecard()
  return `${LAB_PRODUCT_NAME} · ローカル本線 · 2020-26学習 · ${score.summaryLine}`
}

export function labProductRulesLead(): string {
  return (
    `${LAB_PRODUCT_NAME}: ドル円ドンチャンがライブ · ` +
    'ローカル本線（クラウド/GMOプロキシは任意）· holdout合格のみ掲載 · 常勝保証なし'
  )
}
