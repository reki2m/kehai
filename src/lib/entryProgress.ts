/**
 * Realtime Peak entry progress — % of required gates passed.
 * 100% only when every gate for that side is true (same as BUY/SELL).
 * Progress is informational; entry still requires action === BUY|SELL.
 */

export interface ProgressGate {
  id: string
  label: string
  ok: boolean
}

export interface SideProgress {
  pct: number
  passed: number
  total: number
  missing: string[]
  gates: ProgressGate[]
}

export interface EntryProgress {
  buy: SideProgress
  sell: SideProgress
  /** Higher side; null if tied at 0. */
  leading: 'BUY' | 'SELL' | null
  leadingPct: number
  /** True only when leading side is 100% (enter-ready by Peak). */
  enterReady: boolean
}

function sideFromGates(gates: ProgressGate[]): SideProgress {
  const total = gates.length
  const passed = gates.filter((g) => g.ok).length
  const pct =
    total === 0 ? 0 : Math.min(100, Math.round((passed / total) * 100))
  return {
    pct,
    passed,
    total,
    missing: gates.filter((g) => !g.ok).map((g) => g.label),
    gates,
  }
}

export function buildEntryProgress(input: {
  filtersOk: boolean
  windowOk: boolean
  newsOk: boolean
  spreadOk: boolean
  edgeOk: boolean
  atrFloorOk: boolean
  sslLong: boolean
  sslShort: boolean
  adxOk: boolean
  diLong: boolean
  diShort: boolean
  wtAgreeLong: boolean
  wtAgreeShort: boolean
  rsiLongOk: boolean
  rsiShortOk: boolean
  htfLong: boolean
  htfShort: boolean
  nearTrail: boolean
  utFlipLong: boolean
  utFlipShort: boolean
  requireDi: boolean
  requireWt: boolean
  requireRsi: boolean
  requireHtf: boolean
}): EntryProgress {
  const envOk =
    input.windowOk &&
    input.newsOk &&
    input.spreadOk &&
    input.edgeOk &&
    input.atrFloorOk

  const buyGates: ProgressGate[] = [
    { id: 'env', label: '環境', ok: envOk || input.filtersOk },
    { id: 'ssl', label: 'SSL買い', ok: input.sslLong },
    { id: 'adx', label: 'ADX', ok: input.adxOk },
  ]
  if (input.requireDi) {
    buyGates.push({ id: 'di', label: 'DI買い', ok: input.diLong })
  }
  if (input.requireWt) {
    buyGates.push({ id: 'wt', label: 'WT買い', ok: input.wtAgreeLong })
  }
  if (input.requireRsi) {
    buyGates.push({ id: 'rsi', label: 'RSI買い', ok: input.rsiLongOk })
  }
  if (input.requireHtf) {
    buyGates.push({ id: 'htf', label: '上位SSL', ok: input.htfLong })
  }
  buyGates.push({ id: 'near', label: 'UT接近', ok: input.nearTrail || input.utFlipLong })
  buyGates.push({ id: 'flip', label: 'UTフリップ', ok: input.utFlipLong })

  const sellGates: ProgressGate[] = [
    { id: 'env', label: '環境', ok: envOk || input.filtersOk },
    { id: 'ssl', label: 'SSL売り', ok: input.sslShort },
    { id: 'adx', label: 'ADX', ok: input.adxOk },
  ]
  if (input.requireDi) {
    sellGates.push({ id: 'di', label: 'DI売り', ok: input.diShort })
  }
  if (input.requireWt) {
    sellGates.push({ id: 'wt', label: 'WT売り', ok: input.wtAgreeShort })
  }
  if (input.requireRsi) {
    sellGates.push({ id: 'rsi', label: 'RSI売り', ok: input.rsiShortOk })
  }
  if (input.requireHtf) {
    sellGates.push({ id: 'htf', label: '上位SSL', ok: input.htfShort })
  }
  sellGates.push({
    id: 'near',
    label: 'UT接近',
    ok: input.nearTrail || input.utFlipShort,
  })
  sellGates.push({ id: 'flip', label: 'UTフリップ', ok: input.utFlipShort })

  const buy = sideFromGates(buyGates)
  const sell = sideFromGates(sellGates)

  // Never show 100% without UT flip (READY can be high, entry only at flip).
  if (!input.utFlipLong && buy.pct >= 100) buy.pct = 99
  if (!input.utFlipShort && sell.pct >= 100) sell.pct = 99

  let leading: 'BUY' | 'SELL' | null = null
  if (buy.pct > sell.pct && buy.pct > 0) leading = 'BUY'
  else if (sell.pct > buy.pct && sell.pct > 0) leading = 'SELL'
  else if (buy.pct > 0 && buy.pct === sell.pct) leading = 'BUY'

  const leadingPct = leading === 'BUY' ? buy.pct : leading === 'SELL' ? sell.pct : 0

  return {
    buy,
    sell,
    leading,
    leadingPct,
    enterReady: leadingPct === 100,
  }
}
