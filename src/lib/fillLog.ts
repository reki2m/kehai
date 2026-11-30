/**
 * Append-only broker fill audit trail (separate from session score aggregates).
 */
import type { ExitKind, TradeSide } from './sessionStats'

const STORAGE_KEY = 'kehai-fill-log-v1'
const MAX = 2000

export type FillKind = 'ENTRY' | 'EXIT'
export type FillSource = 'manual' | 'auto' | 'import' | 'broker_api'

export interface FillRecord {
  id: string
  /** Links to OpenTrade / ClosedTrade id when known. */
  tradeId: string
  kind: FillKind
  at: number
  pairId: string
  side: TradeSide
  session?: string
  expectedPrice?: number
  fillPrice?: number
  /** Adverse slip vs expected (entry) or recorded on exit. */
  slipPips?: number
  pnlPips?: number
  exit?: ExitKind
  source: FillSource
  /** Board used when marking (synthetic 0.2 vs real broker). */
  boardSource?: 'synthetic' | 'broker'
  boardSpreadPips?: number
  note?: string
}

function empty(): FillRecord[] {
  return []
}

export function loadFillLog(): FillRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return empty()
    const parsed = JSON.parse(raw) as FillRecord[]
    return Array.isArray(parsed) ? parsed : empty()
  } catch {
    return empty()
  }
}

export function saveFillLog(rows: FillRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rows.slice(-MAX)))
  } catch {
    /* ignore */
  }
}

export function appendFill(
  input: Omit<FillRecord, 'id' | 'at'> & { at?: number; id?: string },
): FillRecord {
  const row: FillRecord = {
    id: input.id ?? `f-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: input.at ?? Date.now(),
    tradeId: input.tradeId,
    kind: input.kind,
    pairId: input.pairId,
    side: input.side,
    session: input.session,
    expectedPrice: input.expectedPrice,
    fillPrice: input.fillPrice,
    slipPips: input.slipPips,
    pnlPips: input.pnlPips,
    exit: input.exit,
    source: input.source,
    boardSource: input.boardSource,
    boardSpreadPips: input.boardSpreadPips,
    note: input.note,
  }
  const next = [...loadFillLog(), row].slice(-MAX)
  saveFillLog(next)
  return row
}

export function clearFillLog(): void {
  saveFillLog([])
}

/** Import closed session trades that already carry broker prices. */
export function importClosedAsFills(
  closed: Array<{
    id: string
    openedAt: number
    closedAt: number
    session: string
    side: TradeSide
    expectedEntry: number
    actualEntry?: number
    actualExit?: number
    slipPips: number
    pnlPips: number
    exit: ExitKind
    pairId: string
  }>,
): number {
  const existing = new Set(loadFillLog().map((f) => `${f.tradeId}:${f.kind}`))
  let n = 0
  for (const t of closed) {
    const entryKey = `${t.id}:ENTRY`
    if (!existing.has(entryKey)) {
      appendFill({
        tradeId: t.id,
        kind: 'ENTRY',
        at: t.openedAt,
        pairId: t.pairId,
        side: t.side,
        session: t.session,
        expectedPrice: t.expectedEntry,
        fillPrice: t.actualEntry,
        source: 'import',
      })
      n++
      existing.add(entryKey)
    }
    const exitKey = `${t.id}:EXIT`
    if (!existing.has(exitKey)) {
      appendFill({
        tradeId: t.id,
        kind: 'EXIT',
        at: t.closedAt,
        pairId: t.pairId,
        side: t.side,
        session: t.session,
        expectedPrice: t.expectedEntry,
        fillPrice: t.actualExit,
        slipPips: t.slipPips,
        pnlPips: t.pnlPips,
        exit: t.exit,
        source: 'import',
      })
      n++
      existing.add(exitKey)
    }
  }
  return n
}

export function exportFillLogCsv(rows: FillRecord[] = loadFillLog()): string {
  const header =
    'id,at,tradeId,kind,pairId,side,session,expectedPrice,fillPrice,slipPips,pnlPips,exit,source,boardSource,boardSpreadPips,note'
  const lines = rows.map((r) =>
    [
      r.id,
      r.at,
      r.tradeId,
      r.kind,
      r.pairId,
      r.side,
      r.session ?? '',
      r.expectedPrice ?? '',
      r.fillPrice ?? '',
      r.slipPips ?? '',
      r.pnlPips ?? '',
      r.exit ?? '',
      r.source,
      r.boardSource ?? '',
      r.boardSpreadPips ?? '',
      JSON.stringify(r.note ?? ''),
    ].join(','),
  )
  return [header, ...lines].join('\n')
}

export function exportFillLogJson(rows: FillRecord[] = loadFillLog()): string {
  return JSON.stringify(rows, null, 2)
}

/** JST calendar day key YYYY-MM-DD */
export function jstDayKey(ms: number): string {
  return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' })
}

export interface DayFillRollup {
  day: string
  exits: number
  grossPips: number
  slipPips: number
  /** gross − slip (and later − spread cost if modeled separately). */
  netPips: number
  withBrokerFill: number
}

export function rollupFillsByDay(
  rows: FillRecord[] = loadFillLog(),
  spreadCostPips = 0,
): DayFillRollup[] {
  const map = new Map<string, DayFillRollup>()
  for (const r of rows) {
    if (r.kind !== 'EXIT') continue
    const day = jstDayKey(r.at)
    const cur = map.get(day) ?? {
      day,
      exits: 0,
      grossPips: 0,
      slipPips: 0,
      netPips: 0,
      withBrokerFill: 0,
    }
    const pnl = r.pnlPips ?? 0
    const slip = r.slipPips ?? 0
    cur.exits += 1
    cur.grossPips += pnl + slip
    cur.slipPips += slip
    cur.netPips += pnl - spreadCostPips
    if (r.fillPrice != null) cur.withBrokerFill += 1
    map.set(day, cur)
  }
  return [...map.values()]
    .map((d) => ({
      ...d,
      grossPips: Math.round(d.grossPips * 10) / 10,
      slipPips: Math.round(d.slipPips * 10) / 10,
      netPips: Math.round(d.netPips * 10) / 10,
    }))
    .sort((a, b) => (a.day < b.day ? 1 : -1))
}
