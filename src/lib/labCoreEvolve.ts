/**
 * Bounded core evolution for lab Donchian.
 * Propose inside CORE_BANDS, then adopt only if 2025-01+ holdout re-audit
 * allowlisted; otherwise revert to lock (N70/SL12/TP40…).
 */

import {
  LAB_DONCHIAN_SPEC,
  type DonchianSpec,
} from './labDonchian'
import { adoptAuditedCore } from './labCoreAllowlist'
import {
  fullSpanSeasonalTighten,
  fullSpanSuggestsDefend,
} from './labFullSpanPrior'
import {
  holdoutSuggestsExpand,
  holdoutSuggestsSelective,
} from './labHoldoutPrior'
import { labJournalStats, type LabJournalTrade } from './labJournal'
import type { LedgerTrade } from './shadowLedger'
import { rollupWindows } from './shadowLedger'

function jstMonth(nowMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
  }).formatToParts(new Date(nowMs))
  const m = parts.find((p) => p.type === 'month')?.value
  return m ? Number(m) : 1
}

/** Hard bands — never leave this box (anti-overfit). */
export const CORE_BANDS = {
  n: { min: 60, max: 80, step: 5 },
  atrMin: { min: 2.5, max: 3.5, step: 0.1 },
  cool: { min: 30, max: 50, step: 5 },
  sl: { min: 10, max: 14, step: 1 },
  tp: { min: 35, max: 45, step: 1 },
  hold: { min: 25, max: 35, step: 5 },
} as const

export type CoreKnob = keyof typeof CORE_BANDS

export interface LabCoreDelta {
  n: number
  atrMin: number
  cool: number
  sl: number
  tp: number
  hold: number
}

export interface LabCoreEvolveResult {
  delta: LabCoreDelta
  spec: DonchianSpec
  changed: boolean
  /** True when candidate passed holdout allowlist (or stayed on audited lock). */
  audited: boolean
  reasons: string[]
}

function clamp(v: number, min: number, max: number, step: number): number {
  const c = Math.min(max, Math.max(min, v))
  const n = Math.round((c - min) / step) * step + min
  return Math.round(n * 1000) / 1000
}

export function baselineCoreDelta(): LabCoreDelta {
  const s = LAB_DONCHIAN_SPEC
  return {
    n: s.n,
    atrMin: s.atrMin,
    cool: s.cool,
    sl: s.sl,
    tp: s.tp,
    hold: s.hold,
  }
}

export function applyCoreDelta(
  base: DonchianSpec,
  delta: LabCoreDelta,
): DonchianSpec {
  return {
    ...base,
    n: clamp(delta.n, CORE_BANDS.n.min, CORE_BANDS.n.max, CORE_BANDS.n.step),
    atrMin: clamp(
      delta.atrMin,
      CORE_BANDS.atrMin.min,
      CORE_BANDS.atrMin.max,
      CORE_BANDS.atrMin.step,
    ),
    cool: clamp(
      delta.cool,
      CORE_BANDS.cool.min,
      CORE_BANDS.cool.max,
      CORE_BANDS.cool.step,
    ),
    sl: clamp(delta.sl, CORE_BANDS.sl.min, CORE_BANDS.sl.max, CORE_BANDS.sl.step),
    tp: clamp(delta.tp, CORE_BANDS.tp.min, CORE_BANDS.tp.max, CORE_BANDS.tp.step),
    hold: clamp(
      delta.hold,
      CORE_BANDS.hold.min,
      CORE_BANDS.hold.max,
      CORE_BANDS.hold.step,
    ),
  }
}

function normalize(raw: LabCoreDelta): LabCoreDelta {
  const spec = applyCoreDelta(LAB_DONCHIAN_SPEC, raw)
  return {
    n: spec.n,
    atrMin: spec.atrMin,
    cool: spec.cool,
    sl: spec.sl,
    tp: spec.tp,
    hold: spec.hold,
  }
}

/** Propose a one-step move inside bands (not yet audited). */
export function proposeLabCore(input: {
  journal: readonly LabJournalTrade[]
  shadow: readonly LedgerTrade[]
  prev?: LabCoreDelta | null
  nowMs?: number
}): { candidate: LabCoreDelta; reasons: string[] } {
  const now = input.nowMs ?? Date.now()
  const prev = normalize(input.prev ?? baselineCoreDelta())
  const j = labJournalStats(input.journal, 30)
  const shadow = rollupWindows(input.shadow, now)
  const reasons: string[] = []
  let { n, atrMin, cool, sl, tp, hold } = prev

  const winPct = j.winRate ?? shadow.month.winRate
  const sampleN = Math.max(j.closedN, shadow.month.n)
  const spanDefend = fullSpanSuggestsDefend({
    monthNet: shadow.month.netPips,
    winPct,
    n: sampleN,
  })
  const selective = holdoutSuggestsSelective({
    monthNet: shadow.month.netPips,
    winPct,
    n: sampleN,
  })
  const expand = holdoutSuggestsExpand({
    monthNet: shadow.month.netPips,
    winPct,
    n: shadow.month.n,
  })
  const calMonth = jstMonth(now)
  const seasonal = fullSpanSeasonalTighten(calMonth)

  if (selective) {
    cool = Math.min(CORE_BANDS.cool.max, cool + CORE_BANDS.cool.step)
    atrMin = Math.min(CORE_BANDS.atrMin.max, atrMin + CORE_BANDS.atrMin.step)
    reasons.push(
      spanDefend
        ? '2020-26弱月指紋→cool/ATRを帯内で＋'
        : '弱い月パターン→cool/ATRを帯内で＋',
    )
  } else if (seasonal) {
    cool = Math.min(CORE_BANDS.cool.max, cool + CORE_BANDS.cool.step)
    reasons.push(`2020-26季節弱月(${calMonth}月)→coolを帯内で＋`)
  } else if (expand) {
    atrMin = Math.max(CORE_BANDS.atrMin.min, atrMin - CORE_BANDS.atrMin.step)
    cool = Math.max(CORE_BANDS.cool.min, cool - CORE_BANDS.cool.step)
    reasons.push('強い月→感度を帯内で戻す')
  }

  if (j.closedN >= 10 && j.avgNet != null && j.avgNet <= -2.5) {
    sl = Math.max(CORE_BANDS.sl.min, sl - CORE_BANDS.sl.step)
    reasons.push('手動EV悪化→SLを帯内で−1')
  } else if (j.closedN >= 10 && j.avgNet != null && j.avgNet >= 2) {
    tp = Math.min(CORE_BANDS.tp.max, tp + CORE_BANDS.tp.step)
    reasons.push('手動EV好調→TPを帯内で＋1')
  }

  if (shadow.month.n >= 20 && shadow.month.winRate < 45) {
    n = Math.min(CORE_BANDS.n.max, n + CORE_BANDS.n.step)
    reasons.push('影の勝率低下→Nを帯内で長く')
  } else if (shadow.month.n >= 20 && shadow.month.winRate >= 60 && expand) {
    n = Math.max(CORE_BANDS.n.min, n - CORE_BANDS.n.step)
    reasons.push('影好調→Nを帯内で短く')
  }

  if (j.closedN < 5 && shadow.month.n < 10) {
    const base = baselineCoreDelta()
    n = Math.round((n + base.n) / 2 / CORE_BANDS.n.step) * CORE_BANDS.n.step
    cool =
      Math.round((cool + base.cool) / 2 / CORE_BANDS.cool.step) *
      CORE_BANDS.cool.step
    reasons.push('サンプル不足→ロック寄り提案')
  }

  if (reasons.length === 0) {
    reasons.push('提案なし · 現行コアを再監査')
  }

  return {
    candidate: normalize({ n, atrMin, cool, sl, tp, hold }),
    reasons,
  }
}

/**
 * Evolve core inside bands, then adopt only if holdout-audited.
 * Failed audit → hard revert to lock.
 */
export function evolveLabCore(input: {
  journal: readonly LabJournalTrade[]
  shadow: readonly LedgerTrade[]
  prev?: LabCoreDelta | null
  nowMs?: number
}): LabCoreEvolveResult {
  const { candidate, reasons } = proposeLabCore(input)
  const verdict = adoptAuditedCore(candidate)
  const delta = verdict.delta
  const base = baselineCoreDelta()
  const changed =
    delta.n !== base.n ||
    delta.atrMin !== base.atrMin ||
    delta.cool !== base.cool ||
    delta.sl !== base.sl ||
    delta.tp !== base.tp ||
    delta.hold !== base.hold

  const outReasons = [...reasons.slice(0, 3), verdict.reason]
  if (!verdict.adopted) {
    outReasons.push('ロック N70/SL12/TP40 を維持')
  }

  return {
    delta,
    spec: applyCoreDelta(LAB_DONCHIAN_SPEC, delta),
    changed,
    audited: verdict.audited,
    reasons: outReasons.slice(0, 5),
  }
}
