/**
 * Personal ops product surface for the lab (target: solid 9 for solo use).
 * Single source for banner / rules copy — features already live in #42.
 */

import { LAB_AUTO_ORDER } from './labBroker'
import { coreAllowlistMeta } from './labCoreAllowlist'
import { LAB_HOLDOUT_FROM, LAB_HOLDOUT_MIN_MEAN_MONTH } from './labHoldoutGate'
import { labProductionFleet, labResearchFleet } from './labPairFleet'

export const LAB_PRODUCT_NAME = 'kehaiラボ運用'

export function labProductPillars(): string[] {
  const allow = coreAllowlistMeta()
  const prod = labProductionFleet()
  const research = labResearchFleet()
  return [
    'クラウド同期（ジャーナル・学習・コア）',
    '影vs約定の週次差分（遅延・スベリ・時間切れ後）',
    `GMOプロキシ発注（確認必須 · 自動発注${LAB_AUTO_ORDER ? 'ON' : 'オフ固定'}）`,
    `holdout合格のみ本番（${LAB_HOLDOUT_FROM}〜 · 月次≥${LAB_HOLDOUT_MIN_MEAN_MONTH}p）· 本番${prod.length}/研究${research.length}`,
    `帯内コア進化 · 再監査OKのみ採用（許可${allow.passedN}/${allow.tried}）· NGはロック復帰`,
    '標準フロー: 平日毎朝チェック / 土日週末レビュー',
    '2020-26全期間検証をソフト学習に反映（ロック核は不変）',
  ]
}

export function labProductBanner(): string {
  return `${LAB_PRODUCT_NAME} · 個人運用完成形 · 2020-26学習反映 · 平日チェック / 週末レビュー / 同期 / 確認発注`
}

export function labProductRulesLead(): string {
  return (
    `${LAB_PRODUCT_NAME}: ドル円ドンチャンがライブ · ` +
    'holdout合格のみラボ掲載 · 同期・差分・確認発注・帯内コア進化付き · 常勝保証なし'
  )
}
