import { describe, expect, it } from 'vitest'
import { pickVolRotation, type VolRankRow } from './volRotator'

function row(
  pairId: VolRankRow['pairId'],
  atrPips: number,
  error?: string,
): VolRankRow {
  return {
    pairId,
    label: pairId,
    atrPips,
    bars: 100,
    source: 'test',
    error,
  }
}

describe('pickVolRotation', () => {
  it('stays when current is best', () => {
    const ranks = [row('EURJPY', 3.2), row('USDJPY', 2.1), row('AUDJPY', 1.9)]
    expect(pickVolRotation('EURJPY', ranks)).toBeNull()
  })

  it('switches when challenger clearly livelier', () => {
    const ranks = [row('AUDJPY', 3.5), row('USDJPY', 2.0), row('EURUSD', 1.8)]
    expect(pickVolRotation('USDJPY', ranks)).toBe('AUDJPY')
  })

  it('does not flip on tiny ATR edge', () => {
    const ranks = [row('EURJPY', 2.15), row('USDJPY', 2.05)]
    expect(pickVolRotation('USDJPY', ranks)).toBeNull()
  })

  it('moves when current has no viable reading', () => {
    const ranks = [
      row('AUDJPY', 2.8),
      row('USDJPY', 0, '足不足'),
      row('EURUSD', 1.0),
    ]
    expect(pickVolRotation('USDJPY', ranks, { minAtr: 1.6 })).toBe('AUDJPY')
  })
})
