/**
 * 自立トレーダー用「現在のエントリーサイン」ボード（純関数）。
 *
 * 優先順位: 参加中(HOLD) > GO > READY > 待機(WAIT)
 *  - WAIT  : 最も近い銘柄の進捗%・ATR・不足条件を数値で出す
 *  - READY : UTトレイルまでの残りpips + 進捗
 *  - GO    : 建値 / 損切 / 利確（価格とpips）+ サインからのズレ±pips
 *  - HOLD  : 含み±pips / 損切 / 利確 / BE / 保有分数
 */

import type { DeskPickRow } from './deskCore'
import { DESK_CORE_IDS } from './deskCore'
import type { EntryPickOption } from './entryPick'
import { getPair, type PairId } from './pairs'

export type BoardPhase = 'HOLD' | 'GO' | 'READY' | 'WAIT'
export type BoardSide = 'BUY' | 'SELL'

export interface BoardLevels {
  entry: number | null
  sl: number | null
  tp: number | null
  slPips: number
  tpPips: number
  digits: number
}

export interface BoardChip {
  pairId: PairId
  label: string
  phase: 'GO' | 'READY' | 'WAIT' | 'OFF'
  side: BoardSide | null
  /** チップに出す1つの数値。GO:+TP/−SL READY:残りp WAIT:進捗% */
  valueText: string
  /** 0–100 — ランプの充填率 */
  pct: number
  isOpen: boolean
  isActive: boolean
  dismissed: boolean
}

export interface BoardOpenInput {
  pairId: PairId
  side: BoardSide
  expectedEntry: number
  slPips: number
  tpPips: number
  openedAt: number
}

export interface EntryBoardModel {
  phase: BoardPhase
  pairId: PairId | null
  label: string | null
  side: BoardSide | null
  headline: string
  /** HOLD=含み±p / GO=サインからのズレ±p（有利を＋） */
  pipsNow: number | null
  levels: BoardLevels | null
  /** READY: UTトレイルまでの残り */
  readyPips: number | null
  progressPct: number | null
  atrPips: number | null
  missing: string[]
  detail: string
  grade: string | null
  sessionLabel: string | null
  /** 同時にGOな他銘柄数（連動は1本扱い） */
  otherGo: number
  /** HOLD */
  beArmed: boolean
  heldMin: number | null
  maxHoldMin: number | null
  /** GOを今エントリーできない理由（ゲート） */
  blocked: string | null
  canEntry: boolean
  /** 自動記録の対象か（学習で推奨下げの銘柄は手動のみ） */
  autoEligible: boolean
  chips: BoardChip[]
}

function isGo(a: DeskPickRow['action']): a is 'BUY' | 'SELL' {
  return a === 'BUY' || a === 'SELL'
}
function isReady(a: DeskPickRow['action']): boolean {
  return a === 'READY_BUY' || a === 'READY_SELL'
}
function sideOf(a: DeskPickRow['action']): BoardSide | null {
  if (a === 'BUY' || a === 'READY_BUY') return 'BUY'
  if (a === 'SELL' || a === 'READY_SELL') return 'SELL'
  return null
}

export function signalKey(pairId: PairId, side: BoardSide): string {
  return `${pairId}:${side}`
}

function fmtSigned(n: number): string {
  const r = Math.round(n * 10) / 10
  return `${r >= 0 ? '+' : ''}${r.toFixed(1)}p`
}

export function buildEntryBoard(input: {
  deskRows: DeskPickRow[]
  activePairId: PairId
  open: BoardOpenInput | null
  /** HOLD 時の含み±pips（呼び出し側で銘柄別に計算済み） */
  openPips: number | null
  /** HOLD 時の損切/利確価格（BE反映済み） */
  openLevels: {
    entry: number
    sl: number
    tp: number
    beArmed: boolean
    slPips: number
    tpPips: number
  } | null
  maxHoldBars: number
  entryOptions: EntryPickOption[]
  dismissed: ReadonlySet<string>
  blockReason: string | null
  canMarkEntry: boolean
  nowMs?: number
}): EntryBoardModel {
  const now = input.nowMs ?? Date.now()
  const byId = new Map(input.deskRows.map((r) => [r.pairId, r]))

  const chips: BoardChip[] = DESK_CORE_IDS.map((id) => {
    const row = byId.get(id)
    const label = getPair(id).label
    const isOpen = input.open?.pairId === id
    const base = {
      pairId: id,
      label,
      isOpen,
      isActive: id === input.activePairId,
    }
    if (!row || row.error) {
      return {
        ...base,
        phase: 'OFF' as const,
        side: null,
        valueText: '—',
        pct: 0,
        dismissed: false,
      }
    }
    const side = sideOf(row.action)
    if (isGo(row.action)) {
      return {
        ...base,
        phase: 'GO' as const,
        side,
        valueText: `+${row.tpPips}/−${row.slPips}p`,
        pct: 100,
        dismissed: input.dismissed.has(signalKey(id, row.action)),
      }
    }
    if (isReady(row.action)) {
      const t = row.trailDistancePips
      return {
        ...base,
        phase: 'READY' as const,
        side,
        valueText:
          t != null && Number.isFinite(t) ? `残り${t.toFixed(1)}p` : 'READY',
        pct: Math.max(60, Math.min(99, row.progressPct)),
        dismissed: false,
      }
    }
    return {
      ...base,
      phase: 'WAIT' as const,
      side: row.progressSide,
      valueText: `${Math.round(row.progressPct)}%`,
      pct: Math.max(0, Math.min(99, row.progressPct)),
      dismissed: false,
    }
  })

  const empty = {
    pipsNow: null as number | null,
    levels: null as BoardLevels | null,
    readyPips: null as number | null,
    progressPct: null as number | null,
    atrPips: null as number | null,
    missing: [] as string[],
    grade: null as string | null,
    sessionLabel: null as string | null,
    otherGo: 0,
    beArmed: false,
    heldMin: null as number | null,
    maxHoldMin: null as number | null,
    blocked: null as string | null,
    canEntry: false,
    autoEligible: false,
    chips,
  }

  // ---- HOLD ---------------------------------------------------------------
  if (input.open) {
    const o = input.open
    const meta = getPair(o.pairId)
    const lv = input.openLevels
    const levels: BoardLevels = {
      entry: o.expectedEntry,
      sl: lv?.sl ?? null,
      tp: lv?.tp ?? null,
      slPips: lv?.slPips ?? o.slPips,
      tpPips: lv?.tpPips ?? o.tpPips,
      digits: meta.digits,
    }
    const heldMin = Math.max(0, Math.round((now - o.openedAt) / 60_000))
    const row = byId.get(o.pairId)
    return {
      ...empty,
      phase: 'HOLD',
      pairId: o.pairId,
      label: meta.label,
      side: o.side,
      headline: `参加中 ${meta.label} ${o.side === 'BUY' ? '買い' : '売り'}`,
      pipsNow: input.openPips,
      levels,
      beArmed: lv?.beArmed ?? false,
      heldMin,
      maxHoldMin: input.maxHoldBars,
      atrPips: row?.atrPips ?? null,
      grade: row?.grade ?? null,
      detail: lv?.beArmed
        ? '建値ロック済み · 損切は建値側へ'
        : '損切・利確・時間切れで自動決済',
    }
  }

  // ---- GO -----------------------------------------------------------------
  const goOptions = input.entryOptions.filter(
    (opt) => !input.dismissed.has(signalKey(opt.pairId, opt.side)),
  )
  const pick = goOptions.find((opt) => opt.recommended) ?? goOptions[0]
  if (pick) {
    const meta = getPair(pick.pairId)
    const row = byId.get(pick.pairId)
    const mid = pick.mid ?? row?.mid ?? null
    let drift: number | null = null
    if (
      mid != null &&
      pick.expectedEntry != null &&
      Number.isFinite(mid) &&
      Number.isFinite(pick.expectedEntry)
    ) {
      const raw =
        pick.side === 'BUY'
          ? (mid - pick.expectedEntry) / meta.pip
          : (pick.expectedEntry - mid) / meta.pip
      drift = Math.round(raw * 10) / 10
    }
    const others = goOptions.filter((x) => x.key !== pick.key).length
    return {
      ...empty,
      phase: 'GO',
      pairId: pick.pairId,
      label: meta.label,
      side: pick.side,
      headline: `エントリー ${meta.label} ${pick.side === 'BUY' ? '買い' : '売り'}`,
      pipsNow: drift,
      levels: {
        entry: pick.expectedEntry,
        sl: pick.stopPrice,
        tp: pick.takeProfitPrice,
        slPips: pick.slPips,
        tpPips: pick.tpPips,
        digits: meta.digits,
      },
      atrPips: row?.atrPips ?? null,
      grade: pick.grade,
      sessionLabel: pick.sessionLabel,
      otherGo: others,
      detail: pick.reason,
      blocked: input.blockReason,
      canEntry: input.canMarkEntry,
      autoEligible: pick.recommended,
    }
  }

  // ---- READY --------------------------------------------------------------
  const readyRows = input.deskRows
    .filter((r) => isReady(r.action) && !r.error)
    .sort((a, b) => {
      const ta = a.trailDistancePips ?? Infinity
      const tb = b.trailDistancePips ?? Infinity
      return ta - tb
    })
  const ready = readyRows[0]
  if (ready) {
    const meta = getPair(ready.pairId)
    const side = sideOf(ready.action)
    return {
      ...empty,
      phase: 'READY',
      pairId: ready.pairId,
      label: meta.label,
      side,
      headline: `準備 ${meta.label} ${side === 'BUY' ? '買い' : side === 'SELL' ? '売り' : ''}`.trim(),
      readyPips: ready.trailDistancePips,
      progressPct: ready.progressPct,
      atrPips: ready.atrPips,
      missing: ready.missing ?? [],
      grade: ready.grade,
      sessionLabel: ready.sessionLabel,
      otherGo: readyRows.length - 1,
      levels: {
        entry: ready.entryPrice,
        sl: ready.stopPrice,
        tp: ready.takeProfitPrice,
        slPips: ready.slPips,
        tpPips: ready.tpPips,
        digits: meta.digits,
      },
      detail:
        ready.trailDistancePips != null
          ? `UTトレイルまで残り${ready.trailDistancePips.toFixed(1)}p`
          : ready.reason,
      blocked: input.blockReason,
    }
  }

  // ---- WAIT ---------------------------------------------------------------
  const waitRows = input.deskRows
    .filter((r) => !r.error)
    .sort((a, b) => b.progressPct - a.progressPct)
  const best = waitRows[0]
  if (best) {
    const meta = getPair(best.pairId)
    return {
      ...empty,
      phase: 'WAIT',
      pairId: best.pairId,
      label: meta.label,
      side: best.progressSide,
      headline: '待機',
      progressPct: best.progressPct,
      atrPips: best.atrPips,
      missing: best.missing ?? [],
      grade: best.grade === '—' ? null : best.grade,
      sessionLabel: best.sessionLabel,
      detail: best.reason,
      blocked: input.blockReason,
    }
  }

  return {
    ...empty,
    phase: 'WAIT',
    pairId: null,
    label: null,
    side: null,
    headline: '待機',
    detail: 'デスク銘柄データ待ち',
    blocked: input.blockReason,
  }
}

export { fmtSigned }
