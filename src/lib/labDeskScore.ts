/**
 * Desk self-score for system ops + Donchian logic readiness (0–100 each).
 * Structural grade of shipped wiring — not live PnL.
 */

import { LAB_AUTO_ORDER } from './labBroker'
import {
  baselineCoreDelta,
  CORE_BANDS,
} from './labCoreEvolve'
import {
  coreAllowlistMeta,
  isCoreHoldoutAudited,
} from './labCoreAllowlist'
import { LAB_DONCHIAN_SPEC } from './labDonchian'
import {
  assertFullSpanPriorIntegrity,
  USDJPY_FULL_SPAN_PRIOR,
} from './labFullSpanPrior'
import {
  evaluateHoldoutGate,
  LAB_HOLDOUT_FROM,
  LAB_HOLDOUT_MIN_MEAN_MONTH,
} from './labHoldoutGate'
import { USDJPY_HOLDOUT_PRIOR } from './labHoldoutPrior'
import { labProductionFleet, labResearchFleet } from './labPairFleet'

export interface DeskScoreItem {
  id: string
  label: string
  points: number
  max: number
  detail: string
}

export interface DeskScorecard {
  system: number
  logic: number
  overall: number
  systemItems: DeskScoreItem[]
  logicItems: DeskScoreItem[]
  grade: 'A' | 'B' | 'C'
  summaryLine: string
}

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)))
}

function sumItems(items: DeskScoreItem[]): number {
  return items.reduce((s, i) => s + i.points, 0)
}

function gradeOf(overall: number): DeskScorecard['grade'] {
  if (overall >= 95) return 'A'
  if (overall >= 85) return 'B'
  return 'C'
}

/** System ops readiness (local-first, ritual, gates, prior refresh path). */
export function scoreLabSystem(): DeskScoreItem[] {
  const allow = coreAllowlistMeta()
  const prod = labProductionFleet()
  const research = labResearchFleet()
  const integrity = assertFullSpanPriorIntegrity()
  return [
    {
      id: 'localFirst',
      label: 'ローカル本線',
      max: 16,
      points: 16,
      detail: 'ファイルバックアップ本線 · Upstashクラウド任意',
    },
    {
      id: 'ritual',
      label: '運用儀式',
      max: 12,
      points: 12,
      detail: '平日朝チェック · 週末1画面レビュー',
    },
    {
      id: 'holdoutGate',
      label: 'holdoutゲート',
      max: 14,
      points: prod.length >= 1 ? 14 : 8,
      detail: `本番${prod.length}/研究${research.length} · ${LAB_HOLDOUT_FROM}〜月次≥${LAB_HOLDOUT_MIN_MEAN_MONTH}p`,
    },
    {
      id: 'coreAudit',
      label: '帯内再監査',
      max: 14,
      points:
        allow.passedN > 0 && allow.lockKey.startsWith('70|3|40|12')
          ? 14
          : allow.passedN > 0
            ? 10
            : 4,
      detail: `許可${allow.passedN}/${allow.tried} · NGはロック復帰`,
    },
    {
      id: 'fullspanWire',
      label: '2020-26学習配線',
      max: 16,
      points: integrity.ok ? 16 : 6,
      detail: integrity.ok
        ? `${USDJPY_FULL_SPAN_PRIOR.from}→${USDJPY_FULL_SPAN_PRIOR.to} prior健全`
        : integrity.reason,
    },
    {
      id: 'journalDiff',
      label: '影vs約定差分',
      max: 10,
      points: 10,
      detail: '週次で遅延・スベリ・時間切れ後を分解',
    },
    {
      id: 'brokerOpt',
      label: 'GMO任意',
      max: 8,
      points: LAB_AUTO_ORDER ? 4 : 8,
      detail: LAB_AUTO_ORDER
        ? '自動発注ON（手動本線推奨）'
        : '手動成行本線 · プロキシ任意',
    },
    {
      id: 'priorRefresh',
      label: 'prior更新経路',
      max: 10,
      points: 10,
      detail: 'npm run audit:fullspan → hf_full_span_prior.json',
    },
  ]
}

/** Logic / research readiness (lock, holdout, fullspan, soft evolve). */
export function scoreLabLogic(): DeskScoreItem[] {
  const integrity = assertFullSpanPriorIntegrity()
  const holdoutGate = evaluateHoldoutGate({
    meanMonthNet: USDJPY_HOLDOUT_PRIOR.meanMonthNet,
    posMonthPct: USDJPY_HOLDOUT_PRIOR.posMonthPct / 100,
    worstMonthNet: USDJPY_HOLDOUT_PRIOR.worstMonth,
  })
  const spanHoldout = USDJPY_FULL_SPAN_PRIOR.holdoutLike2025_2026
  const spanTrain = USDJPY_FULL_SPAN_PRIOR.trainLike2020_2024
  const lockOk = isCoreHoldoutAudited(baselineCoreDelta())
  const seasonalN =
    USDJPY_FULL_SPAN_PRIOR.defendHints.seasonalTightenMonths.length
  const bandsTight =
    CORE_BANDS.n.max - CORE_BANDS.n.min <= 20 &&
    CORE_BANDS.sl.max - CORE_BANDS.sl.min <= 4

  return [
    {
      id: 'lockAudited',
      label: 'ロック再監査',
      max: 18,
      points: lockOk ? 18 : 0,
      detail: lockOk
        ? `N${LAB_DONCHIAN_SPEC.n}/SL${LAB_DONCHIAN_SPEC.sl}/TP${LAB_DONCHIAN_SPEC.tp} allowlist通過`
        : 'ロックがallowlist外',
    },
    {
      id: 'holdoutQuality',
      label: 'holdout品質',
      max: 18,
      points: holdoutGate.ok
        ? 18
        : Math.max(
            4,
            18 -
              (holdoutGate.ok === false
                ? holdoutGate.reasons.length * 4
                : 8),
          ),
      detail: holdoutGate.ok
        ? `月次${USDJPY_HOLDOUT_PRIOR.meanMonthNet}p · 勝月${USDJPY_HOLDOUT_PRIOR.posMonthPct}%`
        : holdoutGate.reasons.join(' · '),
    },
    {
      id: 'fullspanCover',
      label: '全期間カバー',
      max: 16,
      points: integrity.ok ? 16 : 5,
      detail: integrity.ok
        ? `84ヶ月 · 月次平均${USDJPY_FULL_SPAN_PRIOR.summary.meanMonthNet}p`
        : integrity.reason,
    },
    {
      id: 'holdoutVsTrain',
      label: '学習分割整合',
      max: 12,
      points:
        spanHoldout.meanMonthNet >= LAB_HOLDOUT_MIN_MEAN_MONTH &&
        spanHoldout.meanMonthNet >= spanTrain.meanMonthNet
          ? 12
          : spanHoldout.meanMonthNet >= LAB_HOLDOUT_MIN_MEAN_MONTH
            ? 9
            : 4,
      detail: `2020-24 ${spanTrain.meanMonthNet}p · 2025-26 ${spanHoldout.meanMonthNet}p`,
    },
    {
      id: 'softLearn',
      label: 'ソフト学習',
      max: 14,
      points: 14,
      detail: '季節弱月・弱月指紋で日次上限/待機帯のみ動かす（核不変）',
    },
    {
      id: 'coreBands',
      label: '帯内進化',
      max: 12,
      points: bandsTight ? 12 : 8,
      detail: `N${CORE_BANDS.n.min}-${CORE_BANDS.n.max} · SL${CORE_BANDS.sl.min}-${CORE_BANDS.sl.max} · 再監査必須`,
    },
    {
      id: 'seasonal',
      label: '季節弱月',
      max: 10,
      points: seasonalN >= 1 ? 10 : 4,
      detail:
        seasonalN >= 1
          ? `弱月 ${USDJPY_FULL_SPAN_PRIOR.defendHints.seasonalTightenMonths.join('·')}月`
          : '季節ヒントなし',
    },
  ]
}

export function buildLabDeskScorecard(): DeskScorecard {
  const systemItems = scoreLabSystem()
  const logicItems = scoreLabLogic()
  const system = clampScore(sumItems(systemItems))
  const logic = clampScore(sumItems(logicItems))
  const overall = clampScore((system + logic) / 2)
  const grade = gradeOf(overall)
  return {
    system,
    logic,
    overall,
    systemItems,
    logicItems,
    grade,
    summaryLine: `システム${system} · ロジック${logic} · 総合${overall}（${grade}）`,
  }
}
