/**
 * Semi-auto journal from shadow ledger:
 *  - close open rows when a matching shadow exit appears
 *  - auto-record closed rows when the operator already pressed 入った
 *  - list one-tap proposals for unmatched recent shadow exits
 */

import { LAB_DONCHIAN_SPEC } from './labDonchian'
import {
  closeLabJournalTrade,
  upsertLabJournal,
  type LabJournalExit,
  type LabJournalTrade,
} from './labJournal'
import type { LabManualEntry } from './labManual'
import type { LedgerTrade } from './shadowLedger'

const MATCH_SEC = 180

function mapExit(reason: string): LabJournalExit {
  if (reason === 'SL' || reason === 'TP' || reason === 'TIME' || reason === 'BE') {
    return reason
  }
  if (reason === 'GAP') return 'OTHER'
  return 'OTHER'
}

function sameSignal(
  j: Pick<LabJournalTrade, 'side' | 'signalTime' | 'entryTime'>,
  s: LedgerTrade,
): boolean {
  if (j.side !== s.side) return false
  const sig = s.signalTime ?? s.entryTime - 60
  if (Math.abs(j.signalTime - sig) <= MATCH_SEC) return true
  if (Math.abs(j.entryTime - s.entryTime) <= MATCH_SEC) return true
  return false
}

function hasJournalForShadow(
  journal: readonly LabJournalTrade[],
  s: LedgerTrade,
): boolean {
  return journal.some((j) => sameSignal(j, s))
}

/** Build a closed journal row that mirrors a shadow exit. */
export function journalFromShadow(
  s: LedgerTrade,
  note: string,
): LabJournalTrade {
  const pip = LAB_DONCHIAN_SPEC.pip
  const signalTime = s.signalTime ?? s.entryTime - 60
  const actionableAt = signalTime + 60
  const exitBy = actionableAt + LAB_DONCHIAN_SPEC.hold * 60
  const lateEntry = s.entryTime - actionableAt > 60
  const afterTimeUp = s.entryTime >= exitBy
  return {
    id: `lab-j:shadow:${s.entryTime}:${s.side}`,
    pairId: 'USDJPY',
    side: s.side,
    signalTime,
    actionableAt,
    entryTime: s.entryTime,
    entryPrice: s.entry ?? 0,
    lateEntry,
    afterTimeUp,
    status: 'closed',
    exitTime: s.exitTime,
    exitPrice: s.exit ?? 0,
    exit: mapExit(s.reason),
    netPips: s.netPips,
    note,
    pip,
    holdMin: LAB_DONCHIAN_SPEC.hold,
    slPips: LAB_DONCHIAN_SPEC.sl,
    tpPips: LAB_DONCHIAN_SPEC.tp,
  }
}

export interface SyncJournalResult {
  journal: LabJournalTrade[]
  changed: boolean
  autoClosed: number
  autoRecorded: number
}

/**
 * Auto-close opens that match a shadow exit; auto-record when 入った was pressed.
 */
export function syncJournalFromShadow(
  journal: readonly LabJournalTrade[],
  shadow: readonly LedgerTrade[],
  manual: readonly LabManualEntry[] = [],
): SyncJournalResult {
  let next = [...journal]
  let autoClosed = 0
  let autoRecorded = 0

  for (const open of journal.filter((t) => t.status === 'open')) {
    const hit = shadow.find((s) => sameSignal(open, s))
    if (!hit) continue
    const before = next
    next = closeLabJournalTrade(next, open.id, {
      exitTime: hit.exitTime,
      exitPrice: hit.exit ?? open.entryPrice,
      exit: mapExit(hit.reason),
      note: `${open.note} · 影${hit.reason}で自動決済`,
    })
    // Prefer shadow net when prices missing on old ledger rows
    if (hit.exit == null || hit.entry == null) {
      next = next.map((t) =>
        t.id === open.id && t.status === 'closed'
          ? { ...t, netPips: hit.netPips }
          : t,
      )
    }
    if (next !== before) autoClosed += 1
  }

  for (const m of manual) {
    const hit = shadow.find((s) => {
      if (s.side !== m.side) return false
      const sig = s.signalTime ?? s.entryTime - 60
      return Math.abs(sig - m.signalTime) <= MATCH_SEC
    })
    if (!hit) continue
    if (hasJournalForShadow(next, hit)) continue
    next = upsertLabJournal(
      next,
      journalFromShadow(
        hit,
        `入った連動 · 影${hit.reason}で自動記録`,
      ),
    )
    autoRecorded += 1
  }

  return {
    journal: next,
    changed: autoClosed > 0 || autoRecorded > 0,
    autoClosed,
    autoRecorded,
  }
}

/** Recent shadow exits not yet in the journal — one-tap accept. */
export function listShadowJournalProposals(
  journal: readonly LabJournalTrade[],
  shadow: readonly LedgerTrade[],
  limit = 8,
): LedgerTrade[] {
  const recent = [...shadow].sort((a, b) => b.exitTime - a.exitTime)
  const out: LedgerTrade[] = []
  for (const s of recent) {
    if (hasJournalForShadow(journal, s)) continue
    out.push(s)
    if (out.length >= limit) break
  }
  return out
}

export function acceptShadowProposal(
  journal: readonly LabJournalTrade[],
  shadow: LedgerTrade,
): LabJournalTrade[] {
  if (hasJournalForShadow(journal, shadow)) return [...journal]
  return upsertLabJournal(
    journal,
    journalFromShadow(shadow, `影どおり記録 · ${shadow.reason}`),
  )
}
