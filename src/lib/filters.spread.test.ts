import { describe, expect, it } from 'vitest'
import {
  brokerSpreadPips,
  estimateSpreadPips,
  isGmoPrincipalHours,
} from './filters'

const PRINCIPAL = Date.UTC(2026, 5, 10, 6, 0, 0) / 1000
const OFF = Date.UTC(2026, 5, 10, 20, 0, 0) / 1000

describe('GMO pair spreads', () => {
  it('keeps 0.2 for USDJPY principal only', () => {
    expect(isGmoPrincipalHours(PRINCIPAL)).toBe(true)
    expect(brokerSpreadPips('USDJPY', PRINCIPAL)).toBe(0.2)
    expect(brokerSpreadPips('EURJPY', PRINCIPAL)).toBe(0.4)
    expect(brokerSpreadPips('AUDJPY', PRINCIPAL)).toBe(0.5)
    expect(brokerSpreadPips('EURUSD', PRINCIPAL)).toBe(0.3)
  })

  it('widens off-hours from the GMO table', () => {
    expect(isGmoPrincipalHours(OFF)).toBe(false)
    expect(brokerSpreadPips('USDJPY', OFF)).toBe(3.8)
    expect(brokerSpreadPips('EURJPY', OFF)).toBe(9.8)
    expect(brokerSpreadPips('AUDJPY', OFF)).toBe(8.8)
  })

  it('estimateSpreadPips is pair-aware', () => {
    expect(estimateSpreadPips(PRINCIPAL, 2, 'USDJPY')).toBe(0.2)
    expect(estimateSpreadPips(PRINCIPAL, 2, 'EURJPY')).toBe(0.4)
  })
})
