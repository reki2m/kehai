/**
 * Full lab trade journal — every operator trade, including entries after the
 * shadow timer expired (time-up). Shadow ledger stays the research truth;
 * this journal is what the operator actually did, for autonomous learning.
 */

export type LabJournalStatus = 'open' | 'closed'
export type LabJournalExit = 'SL' | 'TP' | 'TIME' | 'BE' | 'MANUAL' | 'OTHER'

export interface LabJournalTrade {
  id: string
  pairId: 'USDJPY'
  side: 'BUY' | 'SELL'
  /** Signal bar time if known; else entryTime. */
  signalTime: number
  actionableAt: number
  entryTime: number
  entryPrice: number
  /** True when entry was after the 1-minute actionable window. */
  lateEntry: boolean
  /** True when entry was after the 30-minute hold / time-up. */
  afterTimeUp: boolean
  status: LabJournalStatus
  exitTime: number | null
  exitPrice: number | null
  exit: LabJournalExit | null
  netPips: number | null
  note: string
  pip: number
  holdMin: number
  slPips: number
  tpPips: number
}

const KEY = 'kehai-lab-journal-v1'
const MAX = 2000

export function loadLabJournal(): LabJournalTrade[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const p = JSON.parse(raw) as LabJournalTrade[]
    return Array.isArray(p) ? p : []
  } catch {
    return []
  }
}

export function saveLabJournal(list: readonly LabJournalTrade[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)))
  } catch {
    /* ignore */
  }
}

export function upsertLabJournal(
  list: readonly LabJournalTrade[],
  trade: LabJournalTrade,
): LabJournalTrade[] {
  const next = list.filter((t) => t.id !== trade.id)
  next.push(trade)
  next.sort((a, b) => a.entryTime - b.entryTime)
  return next.slice(-MAX)
}

export function closeLabJournalTrade(
  list: readonly LabJournalTrade[],
  id: string,
  exit: {
    exitTime: number
    exitPrice: number
    exit: LabJournalExit
    note?: string
  },
): LabJournalTrade[] {
  return list.map((t) => {
    if (t.id !== id || t.status !== 'open') return t
    const dir = t.side === 'BUY' ? 1 : -1
    const gross = (dir * (exit.exitPrice - t.entryPrice)) / t.pip
    const net = Math.round((gross - 0.2) * 10) / 10
    return {
      ...t,
      status: 'closed' as const,
      exitTime: exit.exitTime,
      exitPrice: exit.exitPrice,
      exit: exit.exit,
      netPips: net,
      note: exit.note ?? t.note,
    }
  })
}

export interface LabJournalStats {
  n: number
  openN: number
  closedN: number
  lateN: number
  afterTimeUpN: number
  netPips: number
  winRate: number | null
  avgNet: number | null
}

export function labJournalStats(
  list: readonly LabJournalTrade[],
  last = 40,
): LabJournalStats {
  const closed = list.filter((t) => t.status === 'closed' && t.netPips != null)
  const recent = closed.slice(-last)
  const openN = list.filter((t) => t.status === 'open').length
  const lateN = list.filter((t) => t.lateEntry).length
  const afterTimeUpN = list.filter((t) => t.afterTimeUp).length
  if (recent.length === 0) {
    return {
      n: list.length,
      openN,
      closedN: closed.length,
      lateN,
      afterTimeUpN,
      netPips: 0,
      winRate: null,
      avgNet: null,
    }
  }
  const net = recent.reduce((s, t) => s + (t.netPips ?? 0), 0)
  const wins = recent.filter((t) => (t.netPips ?? 0) > 0).length
  return {
    n: list.length,
    openN,
    closedN: closed.length,
    lateN,
    afterTimeUpN,
    netPips: Math.round(net * 10) / 10,
    winRate: Math.round((wins / recent.length) * 1000) / 10,
    avgNet: Math.round((net / recent.length) * 100) / 100,
  }
}

/** Build an open journal row from a live ack (pending or free-form manual). */
export function makeLabJournalEntry(input: {
  side: 'BUY' | 'SELL'
  signalTime: number
  actionableAt: number
  entryTime: number
  entryPrice: number
  exitBy: number
  holdMin: number
  slPips: number
  tpPips: number
  pip: number
  note?: string
}): LabJournalTrade {
  const lateEntry = input.entryTime - input.actionableAt > 60
  const afterTimeUp = input.entryTime >= input.exitBy
  return {
    id: `lab-j:${input.entryTime}:${input.side}`,
    pairId: 'USDJPY',
    side: input.side,
    signalTime: input.signalTime,
    actionableAt: input.actionableAt,
    entryTime: input.entryTime,
    entryPrice: input.entryPrice,
    lateEntry,
    afterTimeUp,
    status: 'open',
    exitTime: null,
    exitPrice: null,
    exit: null,
    netPips: null,
    note:
      input.note ??
      (afterTimeUp
        ? '時間切れ後の手動エントリー'
        : lateEntry
          ? '成行1分超の手動エントリー'
          : '手動エントリー'),
    pip: input.pip,
    holdMin: input.holdMin,
    slPips: input.slPips,
    tpPips: input.tpPips,
  }
}
