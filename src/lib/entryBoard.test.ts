import { describe, it, expect } from 'vitest'
import type { DeskPickRow } from './deskCore'
import type { EntryPickOption } from './entryPick'
import { buildEntryBoard, signalKey } from './entryBoard'
import type { PairId } from './pairs'

function row(over: Partial<DeskPickRow> & { pairId: PairId }): DeskPickRow {
  return {
    label: over.pairId,
    atrPips: 2.2,
    action: 'WAIT',
    labelAction: 'WAIT',
    reason: '待機',
    quality: 0,
    progressPct: 40,
    progressSide: 'BUY',
    filtersOk: true,
    pickScore: 10,
    bars: 200,
    source: 'test',
    mid: 150,
    session: 'tokyo',
    sessionLabel: '東京時間',
    slPips: 12,
    tpPips: 24,
    entryPrice: null,
    stopPrice: null,
    takeProfitPrice: null,
    trailDistancePips: null,
    grade: '—',
    missing: ['ADX', 'UTフリップ'],
    ...over,
  }
}

function option(over: Partial<EntryPickOption>): EntryPickOption {
  return {
    key: 'k',
    pairId: 'USDJPY',
    label: 'ドル円',
    side: 'BUY',
    session: 'tokyo',
    sessionLabel: '東京時間',
    mid: 150.02,
    expectedEntry: 150.0,
    stopPrice: 149.88,
    takeProfitPrice: 150.24,
    slPips: 12,
    tpPips: 24,
    grade: 'A',
    quality: 70,
    pickScore: 95,
    reason: 'Peak GO',
    isActive: true,
    softAvoid: false,
    linkedCount: 1,
    clusterLabels: [],
    recommended: true,
    source: 'desk',
    ...over,
  }
}

const base = {
  activePairId: 'USDJPY' as PairId,
  open: null,
  openPips: null,
  openLevels: null,
  maxHoldBars: 75,
  entryOptions: [] as EntryPickOption[],
  dismissed: new Set<string>(),
  blockReason: null,
  canMarkEntry: true,
}

describe('buildEntryBoard', () => {
  it('WAIT shows the closest pair with numbers', () => {
    const m = buildEntryBoard({
      ...base,
      deskRows: [
        row({ pairId: 'USDJPY', progressPct: 33 }),
        row({ pairId: 'EURJPY', progressPct: 71, progressSide: 'SELL' }),
      ],
    })
    expect(m.phase).toBe('WAIT')
    expect(m.pairId).toBe('EURJPY')
    expect(m.progressPct).toBe(71)
    expect(m.missing).toEqual(['ADX', 'UTフリップ'])
    expect(m.chips.find((c) => c.pairId === 'EURJPY')?.valueText).toBe('71%')
  })

  it('READY shows trail pips remaining, closest first', () => {
    const m = buildEntryBoard({
      ...base,
      deskRows: [
        row({ pairId: 'USDJPY', action: 'READY_BUY', trailDistancePips: 1.6, progressPct: 90 }),
        row({ pairId: 'EURJPY', action: 'READY_SELL', trailDistancePips: 0.8, progressPct: 88 }),
      ],
    })
    expect(m.phase).toBe('READY')
    expect(m.pairId).toBe('EURJPY')
    expect(m.side).toBe('SELL')
    expect(m.readyPips).toBe(0.8)
  })

  it('GO shows SL/TP prices+pips and signed drift', () => {
    const m = buildEntryBoard({
      ...base,
      deskRows: [row({ pairId: 'USDJPY', action: 'BUY', entryPrice: 150.0 })],
      entryOptions: [option({ mid: 150.03 })],
    })
    expect(m.phase).toBe('GO')
    expect(m.levels?.sl).toBe(149.88)
    expect(m.levels?.tp).toBe(150.24)
    expect(m.levels?.slPips).toBe(12)
    expect(m.levels?.tpPips).toBe(24)
    expect(m.pipsNow).toBe(3)
    expect(m.canEntry).toBe(true)
  })

  it('GO is skipped once dismissed, falls back to wait', () => {
    const m = buildEntryBoard({
      ...base,
      deskRows: [row({ pairId: 'USDJPY', action: 'BUY' })],
      entryOptions: [option({})],
      dismissed: new Set([signalKey('USDJPY', 'BUY')]),
    })
    expect(m.phase).toBe('WAIT')
  })

  it('GO surfaces the gate block reason', () => {
    const m = buildEntryBoard({
      ...base,
      deskRows: [row({ pairId: 'USDJPY', action: 'BUY' })],
      entryOptions: [option({})],
      blockReason: '日次ロス上限（本日-12p）',
      canMarkEntry: false,
    })
    expect(m.phase).toBe('GO')
    expect(m.canEntry).toBe(false)
    expect(m.blocked).toContain('日次')
  })

  it('HOLD wins over GO and shows live ± and levels', () => {
    const m = buildEntryBoard({
      ...base,
      deskRows: [row({ pairId: 'EURJPY', action: 'BUY' })],
      entryOptions: [option({ pairId: 'EURJPY', label: 'ユロ円' })],
      open: {
        pairId: 'USDJPY',
        side: 'SELL',
        expectedEntry: 150,
        slPips: 12,
        tpPips: 24,
        openedAt: 0,
      },
      openPips: -2.5,
      openLevels: {
        entry: 150,
        sl: 150.12,
        tp: 149.76,
        beArmed: false,
        slPips: 12,
        tpPips: 24,
      },
      nowMs: 5 * 60_000,
    })
    expect(m.phase).toBe('HOLD')
    expect(m.pairId).toBe('USDJPY')
    expect(m.pipsNow).toBe(-2.5)
    expect(m.levels?.sl).toBe(150.12)
    expect(m.heldMin).toBe(5)
    expect(m.maxHoldMin).toBe(75)
    expect(m.chips.find((c) => c.pairId === 'USDJPY')?.isOpen).toBe(true)
  })
})
