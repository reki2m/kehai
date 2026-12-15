import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LabShadowPanel } from './LabShadowPanel'
import type { DonchianRun } from '../lib/labDonchian'
import type { LabManualEntry } from '../lib/labManual'
import { defaultLabLearn } from '../lib/labLearn'
import { defaultLabCore } from '../lib/labCoreStore'
import { loadSyncMeta } from '../lib/labCloudSync'

const T = Date.UTC(2026, 11, 3, 3, 0, 0) / 1000 // signal bar open (UTC 03:00)

function run(over: Partial<DonchianRun>): DonchianRun {
  return {
    signals: [],
    trades: [],
    open: null,
    pending: null,
    status: {
      atrPips: 2.6,
      atrOk: true,
      hourOk: true,
      sessionOk: true,
      channelHigh: 160.5,
      channelLow: 160.2,
      toSellPips: 5,
      toBuyPips: 12,
    },
    ...over,
  }
}

const base: {
  trades: never[]
  snapshotAgeSec: number
  liveLagSec: number
  liveSource: string
  error: null
  manual: LabManualEntry[]
  journal: never[]
  learn: ReturnType<typeof defaultLabLearn>
  core: ReturnType<typeof defaultLabCore>
  syncBusy: boolean
  syncStatus: null
  syncMeta: ReturnType<typeof loadSyncMeta>
  onAck: () => void
  onJournalEntry: () => void
  onJournalClose: () => void
  onAcceptShadow: () => void
  onSyncNow: () => void
  onImportBundle: () => void
  onExportBundle: () => {
    app: 'kehai'
    kind: 'lab-cloud-v1'
    version: 1
    updatedAt: number
    journal: never[]
    learn: ReturnType<typeof defaultLabLearn>
    core: ReturnType<typeof defaultLabCore>
  }
  onSyncKeyChange: () => void
} = {
  trades: [],
  snapshotAgeSec: 120,
  liveLagSec: 4,
  liveSource: 'biquote',
  error: null,
  manual: [],
  journal: [],
  learn: defaultLabLearn(),
  core: defaultLabCore(),
  syncBusy: false,
  syncStatus: null,
  syncMeta: loadSyncMeta(),
  onAck: () => {},
  onJournalEntry: () => {},
  onJournalClose: () => {},
  onAcceptShadow: () => {},
  onSyncNow: () => {},
  onImportBundle: () => {},
  onExportBundle: () => ({
    app: 'kehai',
    kind: 'lab-cloud-v1',
    version: 1,
    updatedAt: 0,
    journal: [],
    learn: defaultLabLearn(),
    core: defaultLabCore(),
  }),
  onSyncKeyChange: () => {},
}

function html(live: DonchianRun | null, nowSec: number, extra: Partial<typeof base> = {}) {
  return renderToStaticMarkup(
    <LabShadowPanel {...base} {...extra} live={live} nowMs={nowSec * 1000} />,
  )
}

describe('LabShadowPanel manual execution', () => {
  const pending = run({
    pending: { time: T, side: 'SELL', refPrice: 160.5, stop: 160.62, target: 160.1 },
  })

  it('signal state shows an order-ready card and the 入った form', () => {
    const h = html(pending, T + 60 + 12) // 12s after the bar closed
    expect(h).toContain('売り 成行で今すぐ')
    expect(h).toContain('· 12秒')
    expect(h).toContain('160.500') // reference
    expect(h).toContain('損切 −12p')
    expect(h).toContain('160.620') // SL price
    expect(h).toContain('利確 +40p')
    expect(h).toContain('160.100') // TP price (ref − 40p)
    expect(h).toContain('160.400') // BE trigger (10p)
    expect(h).toContain('160.490') // BE lock (entry-1p)
    expect(h).toContain('成行タイム（1分）')
    expect(h).toContain('保有タイマー（30分）')
    expect(h).toContain('入った')
    expect(h).toContain('12:31') // entry bar 12:01 JST + 30 min hold
  })

  it('flags >60s as late', () => {
    const h = html(pending, T + 60 + 75)
    expect(h).toContain('1分超')
    expect(h).toContain('lab-urgent late')
  })

  it('warns when the live data lags more than 15s', () => {
    const h = html(pending, T + 70, { liveLagSec: 40 })
    expect(h).toContain('データ遅れ 40秒')
  })

  it('does not warn on a healthy feed and shows the manual-measure prompt', () => {
    const h = html(run({}), T)
    expect(h).not.toContain('データ遅れ')
    expect(h).toContain('反応時間')
    expect(h).toContain('時間切れ後の建玉も履歴に残す')
  })

  it('hold state tells the operator where to move the stop', () => {
    const open = run({
      open: {
        signalTime: T,
        entryTime: T + 60,
        side: 'BUY',
        entry: 160.0,
        stop: 159.84,
        target: 160.6,
        floatingPips: 3.2,
        barsHeld: 8,
        barsLeft: 37,
        beArmed: false,
      },
    })
    const h = html(open, T + 600)
    expect(h).toContain('買い保有中')
    expect(h).toContain('保有タイマー（30分）')
    expect(h).toContain('21:00') // exitBy − now = (T+1860) − (T+600) = 1260s
    expect(h).toContain('160.100') // BE trigger +10p
    expect(h).toContain('160.010') // lock
    expect(h).toContain('損切を')
  })

  it('shows measured reaction time once entries were logged', () => {
    const h = html(run({}), T, {
      manual: [
        {
          id: '1',
          signalTime: T - 600,
          side: 'BUY',
          refPrice: 160,
          actionableAt: T - 540,
          ackAt: T - 520,
          fillPrice: 160.004,
          pip: 0.01,
        },
      ],
    })
    expect(h).toContain('平均 20秒')
    expect(h).toContain('60秒以内 100%')
    expect(h).toContain('+0.4p')
  })
})
