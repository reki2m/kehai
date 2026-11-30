import { describe, expect, it } from 'vitest'
import {
  displayBidAsk,
  entrySlipPips,
  fillPnlPips,
  parsePriceInput,
  spreadBlocksEntry,
  spreadWarnsEntry,
} from './deskGuards'

describe('parsePriceInput', () => {
  it('rejects empty and zero', () => {
    expect(parsePriceInput('')).toBeNull()
    expect(parsePriceInput('  ')).toBeNull()
    expect(parsePriceInput('0')).toBeNull()
  })
  it('parses positive prices', () => {
    expect(parsePriceInput('154.325')).toBe(154.325)
  })
})

describe('spread thresholds', () => {
  it('never gates on live BBO — desk uses GMO pair spreads', () => {
    expect(spreadWarnsEntry(0.7)).toBe(false)
    expect(spreadBlocksEntry(0.7)).toBe(false)
    expect(spreadBlocksEntry(1.6)).toBe(false)
  })
})

describe('displayBidAsk', () => {
  it('always uses fixed 0.2 around mid (ignores live BBO)', () => {
    const d = displayBidAsk(150, 0.01, 149.9, 150.1)
    expect(d.fromLive).toBe(false)
    expect(d.spreadPips).toBe(0.2)
    expect(d.bid).toBeCloseTo(149.999, 5)
    expect(d.ask).toBeCloseTo(150.001, 5)
  })
})

describe('fill math', () => {
  it('computes slip and pnl', () => {
    expect(entrySlipPips('BUY', 150, 150.03, 0.01)).toBe(3)
    expect(entrySlipPips('BUY', 150, 149.99, 0.01)).toBe(0)
    expect(fillPnlPips('BUY', 150, 150.24, 0.01)).toBe(24)
    expect(fillPnlPips('SELL', 150, 149.76, 0.01)).toBe(24)
  })
})
