/**
 * Trading costs & news filters for KEHAI Edge.
 * High-impact USD/JPY windows (NFP / CPI / FOMC / BoJ) — UTC.
 */

import type { PairId } from './pairs'

export interface NewsWindow {
  start: number // unix sec
  end: number
  label: string
}

/** Approximate / published high-impact windows 2024–2026 (UTC). */
export const HIGH_IMPACT_NEWS: NewsWindow[] = [
  // --- helper pattern: NFP first Fridays ~12:30–14:30 UTC (covers EST/EDT) ---
  ...nfpFridays(2024, 2026),
  // US CPI (selected published dates, ±45m around 12:30/13:30 UTC)
  ...cpiWindows(),
  // FOMC decision + presser blocks
  ...fomcWindows(),
  // BoJ MPM announcement windows (Tokyo midday, variable)
  ...bojWindows(),
]

function nfpFridays(y0: number, y1: number): NewsWindow[] {
  const out: NewsWindow[] = []
  for (let y = y0; y <= y1; y++) {
    for (let m = 0; m < 12; m++) {
      // first Friday
      const d = new Date(Date.UTC(y, m, 1))
      while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1)
      const start = Date.UTC(y, m, d.getUTCDate(), 12, 0) / 1000
      out.push({ start, end: start + 2.5 * 3600, label: '米雇用統計' })
    }
  }
  return out
}

function cpiWindows(): NewsWindow[] {
  // Subset of known/typical mid-month CPI dates (ET 08:30 → UTC 12:30/13:30)
  const days = [
    // 2024
    '2024-01-11', '2024-02-13', '2024-03-12', '2024-04-10', '2024-05-15', '2024-06-12',
    '2024-07-11', '2024-08-14', '2024-09-11', '2024-10-10', '2024-11-13', '2024-12-11',
    // 2025 (BLS schedule)
    '2025-01-15', '2025-02-12', '2025-03-12', '2025-04-10', '2025-05-13', '2025-06-11',
    '2025-07-15', '2025-08-12', '2025-09-11', '2025-10-24', '2025-11-13', '2025-12-18',
    // 2026 (approx mid-month Wed/Thu)
    '2026-01-14', '2026-02-11', '2026-03-11', '2026-04-10', '2026-05-13', '2026-06-10',
    '2026-07-14', '2026-08-12', '2026-09-11', '2026-10-14', '2026-11-12', '2026-12-10',
  ]
  return days.map((iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    const start = Date.UTC(y, m - 1, d, 12, 0) / 1000
    return { start, end: start + 2 * 3600, label: '米CPI' }
  })
}

function fomcWindows(): NewsWindow[] {
  const days = [
    // 2024
    '2024-01-31', '2024-03-20', '2024-05-01', '2024-06-12', '2024-07-31', '2024-09-18',
    '2024-11-07', '2024-12-18',
    // 2025
    '2025-01-29', '2025-03-19', '2025-05-07', '2025-06-18', '2025-07-30', '2025-09-17',
    '2025-10-29', '2025-12-10',
    // 2026 (Clearank)
    '2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16',
    '2026-10-28', '2026-12-16',
  ]
  return days.map((iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    const start = Date.UTC(y, m - 1, d, 17, 30) / 1000
    return { start, end: start + 3 * 3600, label: 'FOMC' }
  })
}

function bojWindows(): NewsWindow[] {
  const days = [
    '2024-01-23', '2024-03-19', '2024-04-26', '2024-06-14', '2024-07-31', '2024-09-20',
    '2024-10-31', '2024-12-19',
    '2025-01-24', '2025-03-19', '2025-05-01', '2025-06-17', '2025-07-31', '2025-09-19',
    '2025-10-30', '2025-12-19',
    '2026-01-23', '2026-03-19', '2026-04-28', '2026-06-18', '2026-07-31', '2026-09-18',
    '2026-10-30', '2026-12-18',
  ]
  return days.map((iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    const start = Date.UTC(y, m - 1, d, 2, 0) / 1000
    return { start, end: start + 6 * 3600, label: '日銀' }
  })
}

export function newsBlackout(unixSec: number): NewsWindow | null {
  for (const w of HIGH_IMPACT_NEWS) {
    if (unixSec >= w.start && unixSec < w.end) return w
  }
  return null
}

/**
 * GMOクリック証券 FXネオ参考スプレッド（銭/pips）。
 * 通常帯: 午前9:00～翌午前3:00 JST = UTC 00:00–18:00
 * ※0.2固定はドル円のみ。他銘柄は表の通常帯を使う。
 */
export const GMO_SPREAD_PRINCIPAL: Partial<Record<PairId, number>> = {
  USDJPY: 0.2,
  EURJPY: 0.4,
  GBPJPY: 0.9,
  AUDJPY: 0.5,
  CADJPY: 0.6,
  /** EURUSD is not on the JPY table — GMO principal ~0.3 assumed. */
  EURUSD: 0.3,
  GBPUSD: 0.4,
  AUDUSD: 0.4,
}

export const GMO_SPREAD_OFFHOURS: Partial<Record<PairId, number>> = {
  USDJPY: 3.8,
  EURJPY: 9.8,
  GBPJPY: 14.8,
  AUDJPY: 8.8,
  CADJPY: 7.9,
  EURUSD: 0.9,
  GBPUSD: 1.2,
  AUDUSD: 1.0,
}

/** @deprecated use brokerSpreadPips('USDJPY') — kept for USDJPY-only call sites. */
export const BROKER_SPREAD_PIPS = 0.2

/** GMO通常帯（JST 9:00–翌3:00）= UTC 00:00–18:00. */
export function isGmoPrincipalHours(unixSec: number = Date.now() / 1000): boolean {
  const hm = ((unixSec % 86400) + 86400) % 86400
  return hm < 18 * 3600
}

/** Pair-aware GMO想定スプレッド。0.2はドル円の通常帯のみ. */
export function brokerSpreadPips(
  pairId: PairId = 'USDJPY',
  unixSec: number = Date.now() / 1000,
): number {
  const principal = isGmoPrincipalHours(unixSec)
  const table = principal ? GMO_SPREAD_PRINCIPAL : GMO_SPREAD_OFFHOURS
  const hit = table[pairId]
  if (hit != null) return hit
  // Unknown pair: never pretend it's USDJPY 0.2.
  return principal ? 0.8 : 2.0
}

/**
 * Desk board 既定スプレッド（通常帯表）。
 * 左上 Bid/Ask・建値は時間帯で広げず、GMOクリック証券の標準スプレッドを使う。
 * 時間帯コスト見積もりは brokerSpreadPips を使う。
 */
export function deskBoardSpreadPips(pairId: PairId = 'USDJPY'): number {
  return GMO_SPREAD_PRINCIPAL[pairId] ?? 0.8
}

/**
 * Estimated FX spread in pips — GMO reference by pair + hours.
 * News blackouts gate entry separately.
 */
export function estimateSpreadPips(
  unixSec?: number,
  _atrPips?: number,
  pairId: PairId = 'USDJPY',
): number {
  return brokerSpreadPips(pairId, unixSec ?? Date.now() / 1000)
}

/** Skip entry when spread too wide for scalping (pair-aware). */
export const MAX_ENTRY_SPREAD_PIPS = 0.5

export function maxEntrySpreadPips(pairId: PairId = 'USDJPY'): number {
  const assumed = GMO_SPREAD_PRINCIPAL[pairId] ?? 0.8
  return Math.max(MAX_ENTRY_SPREAD_PIPS, assumed + 0.15)
}
