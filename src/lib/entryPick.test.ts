import { describe, expect, it } from 'vitest'
import {
  buildEntryPickModel,
  DESK_PACE_PER_PAIR,
  DESK_PACE_SOFT_CAP,
  DESK_PACE_TARGET,
} from './entryPick'
import type { DeskPickRow } from './deskCore'

function row(
  partial: Partial<DeskPickRow> & Pick<DeskPickRow, 'pairId' | 'action'>,
): DeskPickRow {
  return {
    label: partial.pairId,
    atrPips: 3,
    labelAction: partial.action,
    reason: 't',
    quality: 70,
    progressPct: 100,
    progressSide: partial.action === 'BUY' || partial.action === 'SELL'
      ? partial.action
      : null,
    filtersOk: true,
    pickScore: 90,
    bars: 200,
    source: 'test',
    mid: 150,
    session: 'london',
    sessionLabel: 'ロンドン',
    slPips: 12,
    tpPips: 24,
    entryPrice: 150,
    stopPrice: 149.88,
    takeProfitPrice: 150.24,
    trailDistancePips: null,
    grade: 'A',
    ...partial,
  }
}

describe('entryPick pace', () => {
  it('targets ~8 from 5×1.6 toward soft ~10', () => {
    expect(DESK_PACE_PER_PAIR).toBe(1.6)
    expect(DESK_PACE_TARGET).toBe(8)
    expect(DESK_PACE_SOFT_CAP).toBe(10)
  })
})

describe('buildEntryPickModel', () => {
  it('marks linked JPY same-side GOs and recommends one', () => {
    const model = buildEntryPickModel({
      activePairId: 'USDJPY',
      deskRows: [
        row({ pairId: 'USDJPY', action: 'BUY', pickScore: 100 }),
        row({ pairId: 'EURJPY', action: 'BUY', pickScore: 92 }),
        row({ pairId: 'EURUSD', action: 'WAIT', session: null }),
        row({ pairId: 'AUDJPY', action: 'WAIT', session: null }),
        row({ pairId: 'GBPJPY', action: 'WAIT', session: null }),
      ],
      todayTradeCount: 2,
    })
    expect(model.linkedGroups.length).toBeGreaterThanOrEqual(1)
    expect(model.linkedGroups[0]?.pairIds).toEqual(
      expect.arrayContaining(['USDJPY', 'EURJPY']),
    )
    const recommended = model.options.filter((o) => o.recommended)
    expect(recommended).toHaveLength(1)
    expect(recommended[0]?.pairId).toBe('USDJPY')
    expect(model.pace.hint).toContain('5×1.6')
    expect(model.pace.hint).toContain('連動GO')
  })

  it('keeps independent EURUSD GO without forcing a JPY link', () => {
    const model = buildEntryPickModel({
      activePairId: 'EURUSD',
      deskRows: [
        row({ pairId: 'EURUSD', action: 'SELL', pickScore: 88 }),
        row({ pairId: 'USDJPY', action: 'WAIT', session: null }),
        row({ pairId: 'EURJPY', action: 'WAIT', session: null }),
        row({ pairId: 'AUDJPY', action: 'WAIT', session: null }),
        row({ pairId: 'GBPJPY', action: 'WAIT', session: null }),
      ],
    })
    expect(model.options).toHaveLength(1)
    expect(model.linkedGroups).toHaveLength(0)
    expect(model.options[0]?.recommended).toBe(true)
  })
})
