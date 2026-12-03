import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { EntryBoard } from './EntryBoard'
import type { EntryBoardModel } from '../lib/entryBoard'

const noop = () => {}

function base(over: Partial<EntryBoardModel>): EntryBoardModel {
  return {
    phase: 'WAIT',
    pairId: 'USDJPY',
    label: 'ドル円',
    side: 'BUY',
    headline: '待機',
    pipsNow: null,
    levels: null,
    readyPips: null,
    progressPct: 62,
    atrPips: 2.1,
    missing: ['UTフリップ'],
    detail: '',
    grade: null,
    sessionLabel: null,
    otherGo: 0,
    beArmed: false,
    heldMin: null,
    maxHoldMin: null,
    blocked: null,
    canEntry: true,
    autoEligible: true,
    chips: [
      {
        pairId: 'USDJPY',
        label: 'ドル円',
        phase: 'WAIT',
        side: 'BUY',
        valueText: '62%',
        pct: 62,
        isOpen: false,
        isActive: true,
        dismissed: false,
      },
    ],
    ...over,
  }
}

function html(m: EntryBoardModel, autoRecord = true) {
  return renderToStaticMarkup(
    <EntryBoard
      model={m}
      autoRecord={autoRecord}
      onToggleAuto={noop}
      onSelectPair={noop}
      onEntry={noop}
      onExit={noop}
      onCancel={noop}
    />,
  )
}

describe('EntryBoard', () => {
  it('WAIT shows the number and what is missing, no action buttons', () => {
    const h = html(base({}))
    expect(h).toContain('待機')
    expect(h).toContain('62%')
    expect(h).toContain('あと: UTフリップ')
    expect(h).not.toContain('エントリー</button>')
    expect(h).toContain('自動記録 ON')
  })

  it('GO shows entry / stop / take-profit with pips and drift', () => {
    const h = html(
      base({
        phase: 'GO',
        headline: 'GO ドル円 BUY',
        pipsNow: 0.6,
        levels: {
          entry: 150.0,
          sl: 149.88,
          tp: 150.24,
          slPips: 12,
          tpPips: 24,
          digits: 3,
        },
      }),
      false,
    )
    expect(h).toContain('GO ドル円 BUY')
    expect(h).toContain('+0.6p')
    expect(h).toContain('149.880')
    expect(h).toContain('−12p')
    expect(h).toContain('150.240')
    expect(h).toContain('+24p')
    expect(h).toContain('エントリー</button>')
    expect(h).toContain('取り消し')
  })

  it('GO with auto-record on shows no manual buttons', () => {
    const h = html(
      base({
        phase: 'GO',
        headline: 'GO ドル円 BUY',
        levels: { entry: 1, sl: 1, tp: 1, slPips: 12, tpPips: 24, digits: 3 },
      }),
      true,
    )
    expect(h).toContain('自動記録で参加します')
    expect(h).not.toContain('eb-btn')
  })

  it('GO blocked by the gate explains why and disables entry', () => {
    const h = html(
      base({
        phase: 'GO',
        headline: 'GO ドル円 BUY',
        blocked: '日次ロス上限（本日-12p）',
        canEntry: false,
        levels: { entry: 1, sl: 1, tp: 1, slPips: 12, tpPips: 24, digits: 3 },
      }),
    )
    expect(h).toContain('見送り中')
    expect(h).toContain('日次ロス上限')
    expect(h).toContain('disabled')
  })

  it('HOLD shows live ± and 決済 / 取り消し', () => {
    const h = html(
      base({
        phase: 'HOLD',
        headline: '参加中 ドル円 SELL',
        side: 'SELL',
        pipsNow: -3.4,
        heldMin: 7,
        maxHoldMin: 75,
        beArmed: true,
        levels: {
          entry: 150,
          sl: 149.98,
          tp: 149.76,
          slPips: 12,
          tpPips: 24,
          digits: 3,
        },
      }),
    )
    expect(h).toContain('参加中 ドル円 SELL')
    expect(h).toContain('-3.4p')
    expect(h).toContain('建値ロック済')
    expect(h).toContain('保有 7分')
    expect(h).toContain('決済')
    expect(h).toContain('取り消し')
  })

  it('READY shows the remaining pips to the UT trail', () => {
    const h = html(
      base({
        phase: 'READY',
        headline: 'READY ユロ円 SELL',
        readyPips: 1.4,
        progressPct: 91,
        missing: ['UTフリップ'],
      }),
    )
    expect(h).toContain('残り1.4p')
    expect(h).toContain('UTトレイルまで')
  })
})
