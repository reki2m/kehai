import { beforeEach, describe, expect, it } from 'vitest'
import {
  appendFill,
  clearFillLog,
  exportFillLogCsv,
  loadFillLog,
  rollupFillsByDay,
} from './fillLog'

const mem = new Map<string, string>()
beforeEach(() => {
  mem.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v)
      },
      removeItem: (k: string) => {
        mem.delete(k)
      },
    },
  })
  clearFillLog()
})

describe('fillLog', () => {
  it('appends entry and exit and rolls up by day', () => {
    appendFill({
      tradeId: '1',
      kind: 'ENTRY',
      pairId: 'USDJPY',
      side: 'BUY',
      expectedPrice: 150,
      fillPrice: 150.002,
      source: 'manual',
      boardSource: 'synthetic',
      boardSpreadPips: 0.2,
      at: Date.parse('2026-11-30T01:00:00+09:00'),
    })
    appendFill({
      tradeId: '1',
      kind: 'EXIT',
      pairId: 'USDJPY',
      side: 'BUY',
      fillPrice: 150.2,
      slipPips: 0.2,
      pnlPips: 18,
      exit: 'TP',
      source: 'manual',
      at: Date.parse('2026-11-30T02:00:00+09:00'),
    })
    expect(loadFillLog()).toHaveLength(2)
    const days = rollupFillsByDay()
    expect(days[0]?.day).toBe('2026-11-30')
    expect(days[0]?.exits).toBe(1)
    expect(days[0]?.netPips).toBe(18)
    expect(exportFillLogCsv()).toContain('ENTRY')
  })
})
