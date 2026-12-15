/**
 * Lab strategy fleet — only holdout-gated specs are production.
 * Source: USDJPY Donchian lock audit + hf_other_pairs_search bestHoldSurvivors
 * (mean≥40, pos≥60%, worst>−200 on 2025-01+).
 */

import { LAB_DONCHIAN_SPEC } from './labDonchian'
import {
  LAB_HOLDOUT_FROM,
  evaluateHoldoutGate,
  type HoldoutScorecard,
} from './labHoldoutGate'
import { USDJPY_HOLDOUT_PRIOR } from './labHoldoutPrior'
import type { PairId } from './pairs'

export type LabFleetStatus = 'production' | 'research'
export type LabFleetFamily = 'donchian_fade' | 'slot' | 'other'

export interface LabFleetSpec {
  id: string
  pairId: PairId
  label: string
  family: LabFleetFamily
  status: LabFleetStatus
  /** Live interactive engine in the lab UI (others are listed only). */
  liveEngine: 'donchian' | 'none'
  holdout: HoldoutScorecard & { from: string }
  gateReasons: string[]
  paramsSummary: string
  note: string
}

function usdjpyHoldout(): HoldoutScorecard {
  return {
    meanMonthNet: USDJPY_HOLDOUT_PRIOR.meanMonthNet,
    posMonthPct: USDJPY_HOLDOUT_PRIOR.posMonthPct / 100,
    worstMonthNet: USDJPY_HOLDOUT_PRIOR.worstMonth,
    months: 24,
    n: 2479,
  }
}

/** Best EURJPY slot among official holdout survivors. */
const EURJPY_SLOT_HOLDOUT: HoldoutScorecard = {
  meanMonthNet: 43.8,
  posMonthPct: 0.609,
  worstMonthNet: -185.0,
  months: 23,
  n: 485,
}

const EURJPY_SLOT_PARAMS = {
  slotMin: 450,
  dir: 1 as const,
  sl: 20,
  tp: 40,
  hold: 60,
  spread: 0.4,
}

const RESEARCH_REJECTS: Array<{
  pairId: PairId
  label: string
  family: LabFleetFamily
  holdout: HoldoutScorecard
  note: string
}> = [
  {
    pairId: 'EURJPY',
    label: 'ユーロ円ドンチャン',
    family: 'donchian_fade',
    holdout: {
      meanMonthNet: -25.1,
      posMonthPct: 0.609,
      worstMonthNet: -1153.7,
    },
    note: 'ドンチャンholdout不合格 · 研究のみ',
  },
  {
    pairId: 'EURUSD',
    label: 'ユーロドル',
    family: 'other',
    holdout: { meanMonthNet: -40.5, posMonthPct: 0.391, worstMonthNet: -533.6 },
    note: 'holdSurvivors 0 · 研究のみ',
  },
  {
    pairId: 'AUDJPY',
    label: '豪ドル円',
    family: 'other',
    holdout: { meanMonthNet: -10.8, posMonthPct: 0.435, worstMonthNet: -117.7 },
    note: 'holdSurvivors 0 · 研究のみ',
  },
  {
    pairId: 'GBPJPY',
    label: 'ポンド円',
    family: 'other',
    holdout: { meanMonthNet: 24.2, posMonthPct: 0.565, worstMonthNet: -130.0 },
    note: '月次平均がゲート未達（≥40）· 研究のまま',
  },
]

function buildUsdJpy(): LabFleetSpec {
  const holdout = { ...usdjpyHoldout(), from: LAB_HOLDOUT_FROM }
  const gate = evaluateHoldoutGate(holdout)
  return {
    id: 'usdjpy-donchian-fade',
    pairId: 'USDJPY',
    label: 'ドル円ドンチャン逆張り',
    family: 'donchian_fade',
    status: gate.ok ? 'production' : 'research',
    liveEngine: 'donchian',
    holdout,
    gateReasons: gate.ok ? [] : gate.reasons,
    paramsSummary: `N${LAB_DONCHIAN_SPEC.n}/ATR≥${LAB_DONCHIAN_SPEC.atrMin}/cool${LAB_DONCHIAN_SPEC.cool} · SL${LAB_DONCHIAN_SPEC.sl}/TP${LAB_DONCHIAN_SPEC.tp}/hold${LAB_DONCHIAN_SPEC.hold}`,
    note: gate.ok ? '完成形 · ラボ本番エンジン' : 'ゲート不合格（要見直し）',
  }
}

function buildEurJpySlot(): LabFleetSpec {
  const holdout = { ...EURJPY_SLOT_HOLDOUT, from: LAB_HOLDOUT_FROM }
  const gate = evaluateHoldoutGate(holdout)
  const p = EURJPY_SLOT_PARAMS
  return {
    id: 'eurjpy-slot-450',
    pairId: 'EURJPY',
    label: 'ユーロ円スロット',
    family: 'slot',
    status: gate.ok ? 'production' : 'research',
    liveEngine: 'none',
    holdout,
    gateReasons: gate.ok ? [] : gate.reasons,
    paramsSummary: `UTC ${p.slotMin}分 · dir${p.dir} · SL${p.sl}/TP${p.tp}/hold${p.hold} · GMO${p.spread}p`,
    note: gate.ok
      ? 'holdout合格 · ラボ掲載（影ライブはドル円ドンチャンのみ）'
      : 'ゲート不合格',
  }
}

function buildResearch(): LabFleetSpec[] {
  return RESEARCH_REJECTS.map((r) => {
    const holdout = { ...r.holdout, from: LAB_HOLDOUT_FROM }
    const gate = evaluateHoldoutGate(holdout)
    return {
      id: `research-${r.pairId}-${r.family}`,
      pairId: r.pairId,
      label: r.label,
      family: r.family,
      status: 'research' as const,
      liveEngine: 'none' as const,
      holdout,
      gateReasons: gate.ok
        ? ['サバイバー集合外のため研究扱い']
        : gate.reasons,
      paramsSummary: '—',
      note: r.note,
    }
  })
}

export function labPairFleet(): LabFleetSpec[] {
  return [buildUsdJpy(), buildEurJpySlot(), ...buildResearch()]
}

export function labProductionFleet(): LabFleetSpec[] {
  return labPairFleet().filter((s) => s.status === 'production')
}

export function labResearchFleet(): LabFleetSpec[] {
  return labPairFleet().filter((s) => s.status === 'research')
}
