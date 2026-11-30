import { describe, expect, it } from 'vitest'
import { resolveManualClose } from './tradeClose'
import type { OpenTrade } from './sessionStats'

const open: OpenTrade = {
  id: '1',
  openedAt: 1,
  session: 'london',
  side: 'BUY',
  expectedEntry: 150,
  pairId: 'USDJPY',
  slPips: 12,
  tpPips: 24,
}

describe('resolveManualClose', () => {
  it('books TP with default slip', () => {
    const r = resolveManualClose({
      open,
      kind: 'TP',
      slipInput: '0.2',
      actualEntryInput: '',
      actualExitInput: '',
      otherPnl: '',
      pip: 0.01,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.exit).toBe('TP')
    expect(r.pnlPips).toBe(23.8)
  })

  it('uses broker fills for OTHER pnl and ignores empty as zero', () => {
    const empty = resolveManualClose({
      open,
      kind: 'OTHER',
      slipInput: '0.2',
      actualEntryInput: '',
      actualExitInput: '',
      otherPnl: '',
      pip: 0.01,
    })
    expect(empty.ok).toBe(false)

    const fill = resolveManualClose({
      open,
      kind: 'OTHER',
      slipInput: '0.2',
      actualEntryInput: '150.02',
      actualExitInput: '150.20',
      otherPnl: '',
      pip: 0.01,
    })
    expect(fill.ok).toBe(true)
    if (!fill.ok) return
    expect(fill.pnlPips).toBe(18)
    expect(fill.slipPips).toBe(2)
    expect(fill.actualEntry).toBe(150.02)
  })

  it('caps OTHER worse than SL to SL', () => {
    const r = resolveManualClose({
      open,
      kind: 'OTHER',
      slipInput: '0',
      actualEntryInput: '',
      actualExitInput: '',
      otherPnl: '-40',
      pip: 0.01,
    })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.exit).toBe('SL')
    expect(r.pnlPips).toBe(-12)
  })
})
