/**
 * Entry picker for the 5-pair desk.
 *
 * Pace hint: ~1.6 fills / pair → ≈8 toward a soft ~10/day book.
 * Linked same-direction GOs in a correlation cluster count as ONE choice
 * (operator picks which pair), not independent stackable signals.
 */

import type { FxSession } from './apex'
import type { DeskPickRow } from './deskCore'
import {
  DESK_CORE_IDS,
  DESK_PACE_PER_PAIR,
  DESK_PACE_SOFT_CAP,
  DESK_PACE_TARGET,
} from './deskCore'
import { deskBoardSpreadPips } from './filters'
import { getPair, type PairId } from './pairs'

export { DESK_PACE_PER_PAIR, DESK_PACE_SOFT_CAP, DESK_PACE_TARGET }

export type EntryPickSide = 'BUY' | 'SELL'

export interface CorrCluster {
  id: string
  label: string
  pairs: readonly PairId[]
}

/** Desk correlation groups — same-side GOs here are linked, not additive. */
export const DESK_CORR_CLUSTERS: readonly CorrCluster[] = [
  {
    id: 'jpy',
    label: '円クロス連動',
    pairs: ['USDJPY', 'EURJPY', 'AUDJPY', 'GBPJPY'],
  },
  {
    id: 'eur',
    label: 'EUR連動',
    pairs: ['EURUSD', 'EURJPY'],
  },
] as const

export interface EntryPickOption {
  key: string
  pairId: PairId
  label: string
  side: EntryPickSide
  session: FxSession
  sessionLabel: string | null
  mid: number | null
  expectedEntry: number | null
  stopPrice: number | null
  takeProfitPrice: number | null
  slPips: number
  tpPips: number
  grade: string
  quality: number
  pickScore: number
  reason: string
  /** Chart currently showing this pair. */
  isActive: boolean
  /** Soft-avoid from learning. */
  softAvoid: boolean
  /** Same-direction GO count in shared clusters (1 = alone). */
  linkedCount: number
  clusterLabels: string[]
  /** Highest score inside its linked set. */
  recommended: boolean
  source: 'desk' | 'chart'
}

export interface EntryPickModel {
  options: EntryPickOption[]
  /** Linked clusters with 2+ same-side GOs. */
  linkedGroups: Array<{
    clusterId: string
    label: string
    side: EntryPickSide
    pairIds: PairId[]
  }>
  pace: {
    perPair: number
    target: number
    softCap: number
    todayCount: number
    hint: string
  }
}

function clustersFor(pairId: PairId): CorrCluster[] {
  return DESK_CORR_CLUSTERS.filter((c) => c.pairs.includes(pairId))
}

function expectedFromMid(
  pairId: PairId,
  side: EntryPickSide,
  mid: number | null,
): number | null {
  if (mid == null || !Number.isFinite(mid)) return null
  const pair = getPair(pairId)
  const spread = deskBoardSpreadPips(pairId)
  const half = (spread * pair.pip) / 2
  return side === 'BUY' ? mid + half : mid - half
}

function levelsFromEntry(
  pairId: PairId,
  side: EntryPickSide,
  entry: number | null,
  slPips: number,
  tpPips: number,
): { stopPrice: number | null; takeProfitPrice: number | null } {
  if (entry == null || !Number.isFinite(entry)) {
    return { stopPrice: null, takeProfitPrice: null }
  }
  const pip = getPair(pairId).pip
  const long = side === 'BUY'
  return {
    stopPrice: long ? entry - slPips * pip : entry + slPips * pip,
    takeProfitPrice: long ? entry + tpPips * pip : entry - tpPips * pip,
  }
}

function goSide(
  action: DeskPickRow['action'] | EntryPickSide | null | undefined,
): EntryPickSide | null {
  if (action === 'BUY' || action === 'SELL') return action
  return null
}

export function buildEntryPickModel(input: {
  deskRows: DeskPickRow[]
  activePairId: PairId
  /** Live chart sticky / raw GO when desk scan lags. */
  chartOffer?: {
    side: EntryPickSide
    session: FxSession
    sessionLabel: string | null
    slPips: number
    tpPips: number
    grade: string
    mid: number | null
    quality?: number
  } | null
  softAvoidPairs?: readonly PairId[]
  todayTradeCount?: number
}): EntryPickModel {
  const soft = new Set(input.softAvoidPairs ?? [])
  const byId = new Map(input.deskRows.map((r) => [r.pairId, r]))

  const raw: Array<Omit<
    EntryPickOption,
    'linkedCount' | 'clusterLabels' | 'recommended' | 'key'
  >> = []

  for (const id of DESK_CORE_IDS) {
    const row = byId.get(id)
    const side = goSide(row?.action)
    if (!row || !side || !row.session) continue
    const expected =
      row.entryPrice != null && Number.isFinite(row.entryPrice)
        ? row.entryPrice
        : expectedFromMid(id, side, row.mid)
    const fromRow =
      row.stopPrice != null && row.takeProfitPrice != null
        ? { stopPrice: row.stopPrice, takeProfitPrice: row.takeProfitPrice }
        : levelsFromEntry(id, side, expected, row.slPips, row.tpPips)
    raw.push({
      pairId: id,
      label: row.label,
      side,
      session: row.session,
      sessionLabel: row.sessionLabel,
      mid: row.mid,
      expectedEntry: expected,
      stopPrice: fromRow.stopPrice,
      takeProfitPrice: fromRow.takeProfitPrice,
      slPips: row.slPips,
      tpPips: row.tpPips,
      grade: row.grade,
      quality: row.quality,
      pickScore: row.pickScore,
      reason: row.reason,
      isActive: id === input.activePairId,
      softAvoid: soft.has(id),
      source: 'desk',
    })
  }

  const chart = input.chartOffer
  if (chart?.session) {
    const exists = raw.some(
      (o) => o.pairId === input.activePairId && o.side === chart.side,
    )
    if (!exists) {
      const pair = getPair(input.activePairId)
      const expected = expectedFromMid(
        input.activePairId,
        chart.side,
        chart.mid,
      )
      const lv = levelsFromEntry(
        input.activePairId,
        chart.side,
        expected,
        chart.slPips,
        chart.tpPips,
      )
      raw.push({
        pairId: input.activePairId,
        label: pair.label,
        side: chart.side,
        session: chart.session,
        sessionLabel: chart.sessionLabel,
        mid: chart.mid,
        expectedEntry: expected,
        stopPrice: lv.stopPrice,
        takeProfitPrice: lv.takeProfitPrice,
        slPips: chart.slPips,
        tpPips: chart.tpPips,
        grade: chart.grade,
        quality: chart.quality ?? 0,
        pickScore: 95,
        reason: 'チャートGO',
        isActive: true,
        softAvoid: soft.has(input.activePairId),
        source: 'chart',
      })
    }
  }

  const linkedGroups: EntryPickModel['linkedGroups'] = []
  for (const c of DESK_CORR_CLUSTERS) {
    for (const side of ['BUY', 'SELL'] as EntryPickSide[]) {
      const hit = raw.filter(
        (o) => o.side === side && c.pairs.includes(o.pairId),
      )
      if (hit.length >= 2) {
        linkedGroups.push({
          clusterId: c.id,
          label: c.label,
          side,
          pairIds: hit.map((h) => h.pairId),
        })
      }
    }
  }

  const bestByLink = new Map<string, number>()
  for (const g of linkedGroups) {
    const key = `${g.clusterId}:${g.side}`
    let best = -Infinity
    for (const id of g.pairIds) {
      const o = raw.find((x) => x.pairId === id && x.side === g.side)
      if (o && o.pickScore > best) best = o.pickScore
    }
    bestByLink.set(key, best)
  }

  const options: EntryPickOption[] = raw
    .map((o) => {
      const clusters = clustersFor(o.pairId)
      const clusterLabels: string[] = []
      let linkedCount = 1
      let recommended = true
      for (const c of clusters) {
        const g = linkedGroups.find(
          (x) => x.clusterId === c.id && x.side === o.side,
        )
        if (!g) continue
        clusterLabels.push(c.label)
        linkedCount = Math.max(linkedCount, g.pairIds.length)
        const best = bestByLink.get(`${c.id}:${o.side}`) ?? o.pickScore
        if (o.pickScore < best - 0.05) recommended = false
      }
      // Alone in all clusters → recommended if top overall among same side.
      if (clusterLabels.length === 0) {
        const peers = raw.filter((x) => x.side === o.side)
        const top = Math.max(...peers.map((p) => p.pickScore))
        recommended = o.pickScore >= top - 0.05
      }
      return {
        ...o,
        key: `${o.pairId}-${o.side}-${o.source}`,
        linkedCount,
        clusterLabels,
        recommended: recommended && !o.softAvoid,
      }
    })
    .sort((a, b) => {
      if (a.recommended !== b.recommended) return a.recommended ? -1 : 1
      return b.pickScore - a.pickScore
    })

  // Only one recommended flag per linked group.
  for (const g of linkedGroups) {
    const members = options.filter(
      (o) => o.side === g.side && g.pairIds.includes(o.pairId),
    )
    const winner = members.find((m) => m.recommended) ?? members[0]
    for (const m of members) {
      if (winner && m.key !== winner.key) m.recommended = false
    }
  }

  const today = input.todayTradeCount ?? 0
  const linkedNote =
    linkedGroups.length > 0
      ? `連動GO ${linkedGroups.length}組→1本だけ選ぶ`
      : '独立GO'
  const paceHint = `目安 ${DESK_CORE_IDS.length}×${DESK_PACE_PER_PAIR}≈${DESK_PACE_TARGET}本（上限~${DESK_PACE_SOFT_CAP}）· 本日${today}本 · ${linkedNote}`

  return {
    options,
    linkedGroups,
    pace: {
      perPair: DESK_PACE_PER_PAIR,
      target: DESK_PACE_TARGET,
      softCap: DESK_PACE_SOFT_CAP,
      todayCount: today,
      hint: paceHint,
    },
  }
}
