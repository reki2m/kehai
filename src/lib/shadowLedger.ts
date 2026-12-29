/**
 * Entry-independent performance ledgers.
 *
 *  - Lab shadow (Donchian fade): recomputed deterministically from recent M1,
 *    upserted by entry time.
 *  - Desk GO tracker: every Peak GO (5 pairs) is followed as a virtual trade,
 *    whether or not the operator pressed エントリー.
 *
 * Both roll up to JST 本日 / 本月 / 通算.
 */

import { deskBoardSpreadPips } from './filters'
import type { Candle } from './marketData'
import { getPair, type PairId } from './pairs'

export type LedgerSource = 'lab-donchian' | 'desk-go'

export interface LedgerTrade {
  id: string
  source: LedgerSource
  pairId: string
  side: 'BUY' | 'SELL'
  /** Unix seconds. */
  entryTime: number
  exitTime: number
  netPips: number
  reason: string
  /** Optional enrich for journal sync (lab shadow). */
  signalTime?: number
  entry?: number
  exit?: number
}

export interface PerfRollup {
  n: number
  wins: number
  netPips: number
  winRate: number
}

export interface PerfWindows {
  today: PerfRollup
  month: PerfRollup
  all: PerfRollup
  dayKey: string
  monthKey: string
}

const MAX_TRADES = 6000

export function jstKeyFromSec(timeSec: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(timeSec * 1000))
}

function emptyRollup(): PerfRollup {
  return { n: 0, wins: 0, netPips: 0, winRate: 0 }
}

function addTo(r: PerfRollup, t: LedgerTrade): void {
  r.n += 1
  if (t.netPips > 0) r.wins += 1
  r.netPips += t.netPips
}

function finish(r: PerfRollup): PerfRollup {
  return {
    n: r.n,
    wins: r.wins,
    netPips: Math.round(r.netPips * 10) / 10,
    winRate: r.n ? Math.round((r.wins / r.n) * 1000) / 10 : 0,
  }
}

/** Re-price a rollup at a higher per-trade cost (shadow trades are booked at GMO 0.2p). */
export function netAtCost(r: PerfRollup, extraPipsPerTrade: number): number {
  return Math.round((r.netPips - extraPipsPerTrade * r.n) * 10) / 10
}

/** Roll closed trades up by exit time (JST). */
export function rollupWindows(
  trades: readonly LedgerTrade[],
  nowMs: number = Date.now(),
): PerfWindows {
  const dayKey = jstKeyFromSec(Math.floor(nowMs / 1000))
  const monthKey = dayKey.slice(0, 7)
  const today = emptyRollup()
  const month = emptyRollup()
  const all = emptyRollup()
  for (const t of trades) {
    addTo(all, t)
    const k = jstKeyFromSec(t.exitTime)
    if (k === dayKey) addTo(today, t)
    if (k.slice(0, 7) === monthKey) addTo(month, t)
  }
  return {
    today: finish(today),
    month: finish(month),
    all: finish(all),
    dayKey,
    monthKey,
  }
}

export interface DailyPerf {
  day: string
  net: number
  n: number
  wins: number
  winRate: number
}

/** Per-JST-day net for the last `days` days (oldest first), for sparklines. */
export function dailySeries(
  trades: readonly LedgerTrade[],
  days: number,
  nowMs: number = Date.now(),
): Array<{ day: string; net: number; n: number }> {
  return dailyRollup(trades, days, nowMs).map(({ day, net, n }) => ({
    day,
    net,
    n,
  }))
}

/** Last `days` JST days with win rate, newest last. */
export function dailyRollup(
  trades: readonly LedgerTrade[],
  days: number,
  nowMs: number = Date.now(),
): DailyPerf[] {
  const by = new Map<string, { net: number; n: number; wins: number }>()
  for (const t of trades) {
    const k = jstKeyFromSec(t.exitTime)
    const cur = by.get(k) ?? { net: 0, n: 0, wins: 0 }
    cur.net += t.netPips
    cur.n += 1
    if (t.netPips > 0) cur.wins += 1
    by.set(k, cur)
  }
  const out: DailyPerf[] = []
  for (let i = days - 1; i >= 0; i--) {
    const k = jstKeyFromSec(Math.floor(nowMs / 1000) - i * 86400)
    const v = by.get(k)
    const n = v?.n ?? 0
    const wins = v?.wins ?? 0
    out.push({
      day: k,
      net: Math.round((v?.net ?? 0) * 10) / 10,
      n,
      wins,
      winRate: n ? Math.round((wins / n) * 1000) / 10 : 0,
    })
  }
  return out
}

/** Net of trades that closed within the last `days` days (rolling, not calendar). */
export function trailingNet(
  trades: readonly LedgerTrade[],
  days: number,
  nowMs: number = Date.now(),
): { net: number; n: number } {
  const from = nowMs / 1000 - days * 86400
  let net = 0
  let n = 0
  for (const t of trades) {
    if (t.exitTime >= from) {
      net += t.netPips
      n += 1
    }
  }
  return { net: Math.round(net * 10) / 10, n }
}

export type HealthLevel = 'ok' | 'warn' | 'stop'

/**
 * Strategy-health lamp from the shadow's own trailing results (advisory only).
 * Research: pausing after a 10-day shadow loss of 250p+ trimmed max drawdown
 * (≈680→530p) without hurting the mean; stricter limits cost return.
 */
export function strategyHealth(
  trades: readonly LedgerTrade[],
  nowMs: number = Date.now(),
): { level: HealthLevel; net: number; n: number } {
  const { net, n } = trailingNet(trades, 10, nowMs)
  const level: HealthLevel = net <= -250 ? 'stop' : net <= -150 ? 'warn' : 'ok'
  return { level, net, n }
}

export function upsertTrades(
  existing: readonly LedgerTrade[],
  incoming: readonly LedgerTrade[],
): LedgerTrade[] {
  const map = new Map(existing.map((t) => [t.id, t]))
  for (const t of incoming) map.set(t.id, t)
  return [...map.values()]
    .sort((a, b) => a.exitTime - b.exitTime)
    .slice(-MAX_TRADES)
}

/**
 * Rebuild the covered window from a fresh sim, keep only trades that closed
 * before `fromSec` (outside the newly recomputed span).
 */
export function replaceTradesFrom(
  existing: readonly LedgerTrade[],
  incoming: readonly LedgerTrade[],
  fromSec: number,
): LedgerTrade[] {
  const kept = existing.filter((t) => t.exitTime < fromSec)
  return upsertTrades(kept, incoming)
}

// ------------------------------------------------------------------ storage
const LAB_KEY = 'kehai-lab-shadow-v2'
const SIG_KEY = 'kehai-signal-ledger-v1'

export function loadLabLedger(): LedgerTrade[] {
  try {
    const raw = localStorage.getItem(LAB_KEY)
    if (!raw) return []
    const p = JSON.parse(raw) as { trades?: LedgerTrade[] }
    return Array.isArray(p.trades) ? p.trades : []
  } catch {
    return []
  }
}

export function saveLabLedger(trades: readonly LedgerTrade[]): void {
  try {
    localStorage.setItem(LAB_KEY, JSON.stringify({ trades: trades.slice(-MAX_TRADES) }))
  } catch {
    /* ignore */
  }
}

// -------------------------------------------------------------- desk GO tracker
export interface SigOpen {
  id: string
  pairId: PairId
  side: 'BUY' | 'SELL'
  entry: number
  stop: number
  target: number
  slPips: number
  tpPips: number
  maxHold: number
  /** Unix seconds of the first bar that can fill / stop this trade. */
  openedAt: number
}

export interface SigLedgerState {
  open: Partial<Record<PairId, SigOpen>>
  closed: LedgerTrade[]
  /** Last GO bar already tracked per pair (`side:barTime`). */
  seen: Partial<Record<PairId, string>>
}

export function emptySigLedger(): SigLedgerState {
  return { open: {}, closed: [], seen: {} }
}

export function loadSigLedger(): SigLedgerState {
  try {
    const raw = localStorage.getItem(SIG_KEY)
    if (!raw) return emptySigLedger()
    const p = JSON.parse(raw) as Partial<SigLedgerState>
    return {
      open: p.open ?? {},
      closed: Array.isArray(p.closed) ? p.closed : [],
      seen: p.seen ?? {},
    }
  } catch {
    return emptySigLedger()
  }
}

export function saveSigLedger(s: SigLedgerState): void {
  try {
    localStorage.setItem(
      SIG_KEY,
      JSON.stringify({ ...s, closed: s.closed.slice(-MAX_TRADES) }),
    )
  } catch {
    /* ignore */
  }
}

export interface SigRowInput {
  pairId: PairId
  action: string
  /** Last completed bar time (sec) — dedupes a GO across polls. */
  barTime: number | null
  entryPrice: number | null
  mid: number | null
  stopPrice: number | null
  takeProfitPrice: number | null
  slPips: number
  tpPips: number
  maxHold: number
  bars: readonly Candle[]
}

/** Advance one open virtual trade across the bars after its open time. */
export function resolveSigOpen(
  o: SigOpen,
  bars: readonly Candle[],
): { closed: LedgerTrade | null } {
  const pip = getPair(o.pairId).pip
  const dir = o.side === 'BUY' ? 1 : -1
  let held = 0
  for (const b of bars) {
    if (b.time < o.openedAt) continue
    held += 1
    let exitPx: number | null = null
    let reason = ''
    if (dir === 1) {
      if (b.low <= o.stop) {
        exitPx = o.stop
        reason = 'SL'
      } else if (b.high >= o.target) {
        exitPx = o.target
        reason = 'TP'
      }
    } else if (b.high >= o.stop) {
      exitPx = o.stop
      reason = 'SL'
    } else if (b.low <= o.target) {
      exitPx = o.target
      reason = 'TP'
    }
    if (exitPx == null && held >= o.maxHold) {
      exitPx = b.close
      reason = 'TIME'
    }
    if (exitPx != null) {
      const gross = (dir * (exitPx - o.entry)) / pip
      const net = gross - deskBoardSpreadPips(o.pairId)
      return {
        closed: {
          id: o.id,
          source: 'desk-go',
          pairId: o.pairId,
          side: o.side,
          entryTime: o.openedAt,
          exitTime: b.time,
          netPips: Math.round(net * 10) / 10,
          reason,
        },
      }
    }
  }
  return { closed: null }
}

/**
 * One tracker tick: close what resolved, then open new GOs (one per pair).
 * Pure — caller persists.
 */
export function stepSigLedger(
  state: SigLedgerState,
  rows: readonly SigRowInput[],
): SigLedgerState {
  const open = { ...state.open }
  const seen = { ...state.seen }
  const closed = [...state.closed]

  for (const row of rows) {
    const cur = open[row.pairId]
    if (cur) {
      const r = resolveSigOpen(cur, row.bars)
      if (r.closed) {
        closed.push(r.closed)
        delete open[row.pairId]
      }
    }
    const isGo = row.action === 'BUY' || row.action === 'SELL'
    if (!isGo || row.barTime == null) continue
    const key = `${row.action}:${row.barTime}`
    if (seen[row.pairId] === key) continue
    if (open[row.pairId]) {
      seen[row.pairId] = key
      continue
    }
    const entry = row.entryPrice ?? row.mid
    if (entry == null || !Number.isFinite(entry)) continue
    const pip = getPair(row.pairId).pip
    const dir = row.action === 'BUY' ? 1 : -1
    const stop = row.stopPrice ?? entry - dir * row.slPips * pip
    const target = row.takeProfitPrice ?? entry + dir * row.tpPips * pip
    seen[row.pairId] = key
    open[row.pairId] = {
      id: `desk-go:${row.pairId}:${row.barTime}`,
      pairId: row.pairId,
      side: row.action as 'BUY' | 'SELL',
      entry,
      stop,
      target,
      slPips: row.slPips,
      tpPips: row.tpPips,
      maxHold: row.maxHold,
      openedAt: row.barTime + 60,
    }
  }
  return { open, seen, closed: closed.slice(-MAX_TRADES) }
}
