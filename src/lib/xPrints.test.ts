import { describe, expect, it } from 'vitest'
import type { CalendarEvent } from './newsFeed'
import { applyStatPrints, parseStatPrint } from './xPrints'

function ev(partial: Partial<CalendarEvent> & Pick<CalendarEvent, 'id' | 'title'>): CalendarEvent {
  return {
    time: 1_000,
    country: 'USD',
    impact: 'High',
    importance: 5,
    kind: 'calendar',
    ...partial,
  }
}

describe('parseStatPrint', () => {
  it('reads a Japanese ISM figure and claims', () => {
    const ism = parseStatPrint('米11月ＩＳＭ非製造指数、55.8に上昇')
    expect(ism).toMatchObject({ country: 'USD', topic: 'ism-svc', actual: '55.8' })
    const claims = parseStatPrint('米新規失業保険申請、18.1万件と57年ぶり低水準')
    expect(claims).toMatchObject({ country: 'USD', topic: 'claims', actual: '18.1万件' })
  })

  it('reads an English actual and a signed gas draw', () => {
    const cpi = parseStatPrint('US CPI (YoY) ACTUAL 3.1% VS 2.9% EXPECTED')
    expect(cpi).toMatchObject({
      country: 'USD',
      topic: 'cpi',
      actual: '3.1%',
      period: 'yy',
      core: false,
    })
    const gas = parseStatPrint(
      'EIA REPORTS US NATURAL GAS INVENTORIES DROPPED BY 24 BCF LAST WEEK.',
    )
    expect(gas).toMatchObject({ country: 'USD', topic: 'gas', actual: '-24B' })
  })

  it('ignores chatter and anniversary wording with no release figure', () => {
    expect(parseStatPrint('HUANG: VANCE CALLED ME')).toBeNull()
    expect(parseStatPrint('バフェット氏が築いた資産の話')).toBeNull()
    expect(parseStatPrint('米ISM非製造業指数、9カ月ぶり高水準')).toBeNull()
    expect(parseStatPrint('米新規失業保険申請件数、1960年代以来の低水準')).toBeNull()
  })
})

describe('applyStatPrints', () => {
  it('writes the figure onto the matching empty calendar row', () => {
    const events = [
      ev({ id: 'ism', title: 'ISM非製造業PMI', time: 1_000 }),
      ev({ id: 'cpi-m', title: '消費者物価指数(CPI) 前月比', time: 2_000 }),
      ev({ id: 'cpi-y', title: '消費者物価指数(CPI) 前年比', time: 2_000 }),
    ]
    const next = applyStatPrints(events, [
      {
        source: 'X · ロイター',
        title: 'ロイター · 米11月ISM非製造指数、55.8に上昇',
        summary: '米11月ISM非製造指数、55.8に上昇',
        time: 1_030,
      },
      {
        source: 'X · FirstSquawk',
        title: 'FirstSquawk · US CPI ACTUAL 3.1%',
        summary: 'US CPI ACTUAL 3.1%',
        time: 2_010,
      },
    ])
    expect(next.find((e) => e.id === 'ism')?.actual).toBe('55.8')
    // Two CPI rows at the same minute and no y/y or m/m in the post: leave both.
    expect(next.find((e) => e.id === 'cpi-m')?.actual).toBeUndefined()
    expect(next.find((e) => e.id === 'cpi-y')?.actual).toBeUndefined()
  })

  it('fills only the y/y CPI when the post says so', () => {
    const events = [
      ev({ id: 'cpi-m', title: '消費者物価指数(CPI) 前月比', time: 2_000 }),
      ev({ id: 'cpi-y', title: '消費者物価指数(CPI) 前年比', time: 2_000, actual: undefined }),
    ]
    const next = applyStatPrints(events, [
      {
        source: 'X · DeItaone',
        title: 'DeItaone · US CPI YoY ACTUAL 3.1%',
        summary: 'US CPI YoY ACTUAL 3.1%',
        time: 2_005,
      },
    ])
    expect(next.find((e) => e.id === 'cpi-y')?.actual).toBe('3.1%')
    expect(next.find((e) => e.id === 'cpi-m')?.actual).toBeUndefined()
  })

  it('also fills from fast RSS wires, not only X', () => {
    const events = [ev({ id: 'nfp', title: '雇用統計', time: 3_000 })]
    const next = applyStatPrints(events, [
      {
        source: 'FJ',
        title: 'FJ · US NFP ACTUAL 180K',
        summary: 'US non-farm payrolls ACTUAL 180',
        time: 3_010,
      },
    ])
    expect(next.find((e) => e.id === 'nfp')?.actual).toBe('180')
  })
})
