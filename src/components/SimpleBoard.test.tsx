import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SimpleBoard } from './SimpleBoard'
import { labBoardSignal } from '../lib/labBoardSignal'
import type { DonchianRun } from '../lib/labDonchian'
import { getPair } from '../lib/pairs'
import type { SimpleSignal } from '../lib/simpleSignal'

const pair = getPair('USDJPY')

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

function waitSignal(): SimpleSignal {
  return labBoardSignal({
    signals: [],
    trades: [],
    open: null,
    pending: null,
    status: emptyStatus,
  })
}

describe('SimpleBoard hold timer', () => {
  it('shows 30-min countdown under 買い保有', () => {
    const live: DonchianRun = {
      signals: [],
      trades: [],
      open: {
        signalTime: 1,
        entryTime: 1_700_000_000,
        side: 'BUY',
        entry: 162.0,
        stop: 161.88,
        target: 162.4,
        floatingPips: 2,
        barsHeld: 5,
        barsLeft: 25,
        beArmed: false,
      },
      pending: null,
      status: emptyStatus,
    }
    const signal = labBoardSignal(live)
    const nowMs = (1_700_000_000 + 10 * 60) * 1000 // 10 min into hold
    const html = renderToStaticMarkup(
      <SimpleBoard
        signal={signal}
        pair={pair}
        inPosition={false}
        nowMs={nowMs}
      />,
    )
    expect(html).toContain('買い保有')
    expect(html).toContain('保有タイマー（30分）')
    expect(html).toContain('20:00')
    expect(html).toContain('手仕舞い')
  })

  it('hides hold timer when not in a lab open', () => {
    const html = renderToStaticMarkup(
      <SimpleBoard
        signal={waitSignal()}
        pair={pair}
        inPosition={false}
        nowMs={Date.now()}
      />,
    )
    expect(html).not.toContain('保有タイマー')
  })
})
