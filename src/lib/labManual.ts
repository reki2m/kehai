/**
 * Manual execution log for the lab Donchian fade: how fast the operator really enters
 * (the edge halves after ~2 minutes) and how far the fill is from the signal price.
 */

export interface LabManualEntry {
  id: string
  signalTime: number
  side: 'BUY' | 'SELL'
  refPrice: number
  /** Bar-close time the signal became actionable (unix sec). */
  actionableAt: number
  /** When the operator pressed 入った (unix sec). */
  ackAt: number
  fillPrice: number | null
  pip: number
}

const KEY = 'kehai-lab-manual-v1'
const MAX = 400

export function loadLabManual(): LabManualEntry[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const p = JSON.parse(raw) as LabManualEntry[]
    return Array.isArray(p) ? p : []
  } catch {
    return []
  }
}

export function saveLabManual(list: readonly LabManualEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)))
  } catch {
    /* ignore */
  }
}

/** Adverse slippage in pips (positive = worse than the signal price). */
export function slipPips(e: LabManualEntry): number | null {
  if (e.fillPrice == null || !Number.isFinite(e.fillPrice)) return null
  const raw = e.side === 'BUY' ? e.fillPrice - e.refPrice : e.refPrice - e.fillPrice
  return Math.round((raw / e.pip) * 10) / 10
}

export interface LabManualStats {
  n: number
  avgReactSec: number | null
  within60: number | null
  within120: number | null
  avgSlip: number | null
  slipN: number
}

export function labManualStats(list: readonly LabManualEntry[], last = 30): LabManualStats {
  const recent = list.slice(-last)
  if (recent.length === 0) {
    return { n: 0, avgReactSec: null, within60: null, within120: null, avgSlip: null, slipN: 0 }
  }
  const react = recent.map((e) => Math.max(0, e.ackAt - e.actionableAt))
  const slips = recent.map(slipPips).filter((x): x is number => x != null)
  const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
  return {
    n: recent.length,
    avgReactSec: Math.round(avg(react)),
    within60: Math.round((react.filter((x) => x <= 60).length / react.length) * 100),
    within120: Math.round((react.filter((x) => x <= 120).length / react.length) * 100),
    avgSlip: slips.length ? Math.round(avg(slips) * 10) / 10 : null,
    slipN: slips.length,
  }
}
