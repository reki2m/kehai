import { describe, expect, it } from 'vitest'
import { labBoardSignal } from './labBoardSignal'
import type { DonchianRun } from './labDonchian'

const emptyStatus = {
  atrPips: 4,
  atrOk: true,
  hourOk: true,
  sessionOk: true,
  channelHigh: 162.2,
  channelLow: 162.0,
  toSellPips: 5,
  toBuyPips: 15,
}

describe('labBoardSignal', () => {
  it('maps open SELL to 売り保有 with lab track', () => {
    const live: DonchianRun = {
      signals: [],
      trades: [],
      open: {
        signalTime: 1,
        entryTime: 61,
        side: 'SELL',
        entry: 162.1,
        stop: 162.22,
        target: 161.7,
        floatingPips: -2,
        barsHeld: 5,
        barsLeft: 25,
        beArmed: false,
      },
      pending: null,
      status: emptyStatus,
    }
    const s = labBoardSignal(live)
    expect(s.track).toBe('lab')
    expect(s.action).toBe('SELL')
    expect(s.label).toContain('売り')
    expect(s.reason).not.toMatch(/UT|SSL|Peak/i)
    expect(s.holdMin).toBe(30)
    expect(s.holdExitBy).toBe(61 + 30 * 60)
    expect(s.reason).toContain('30分')
  })

  it('maps open BUY to 買い保有 with 30-min hold deadline', () => {
    const live: DonchianRun = {
      signals: [],
      trades: [],
      open: {
        signalTime: 1,
        entryTime: 1000,
        side: 'BUY',
        entry: 162.0,
        stop: 161.88,
        target: 162.4,
        floatingPips: 3,
        barsHeld: 10,
        barsLeft: 20,
        beArmed: true,
      },
      pending: null,
      status: emptyStatus,
    }
    const s = labBoardSignal(live)
    expect(s.label).toBe('買い保有')
    expect(s.holdMin).toBe(30)
    expect(s.holdExitBy).toBe(1000 + 1800)
  })

  it('uses gate copy without Peak UT flip language', () => {
    const live: DonchianRun = {
      signals: [],
      trades: [],
      open: null,
      pending: null,
      status: { ...emptyStatus, atrOk: false, atrPips: 2.1 },
    }
    const s = labBoardSignal(live)
    expect(s.label).toBe('ゲート待ち')
    expect(s.reason).toContain('ATR')
    expect(s.reason).not.toMatch(/UTフリップ/)
  })
})
