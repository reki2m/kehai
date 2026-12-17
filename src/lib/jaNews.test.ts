import { describe, expect, it } from 'vitest'
import {
  displayCalendarCountry,
  displayCalendarTitle,
  translateEventTitle,
} from './jaNews'

describe('translateEventTitle', () => {
  it('localizes common indicator titles that used to stay English', () => {
    expect(translateEventTitle('Leading Indicators')).toBe('景気先行指数')
    expect(translateEventTitle('Current Account')).toBe('経常収支')
    expect(translateEventTitle('Sentix Investor Confidence')).toBe(
      'センティックス投資家信頼感',
    )
    expect(translateEventTitle('FOMC Economic Projections')).toBe(
      'FOMC経済見通し',
    )
    expect(translateEventTitle('Revised Nonfarm Productivity q/q')).toBe(
      '非農業部門生産性 改定 前期比',
    )
    expect(translateEventTitle('Index of Services 3m/3m')).toBe(
      'サービス業指数 3カ月比',
    )
    expect(translateEventTitle('Italian Quarterly Unemployment Rate')).toBe(
      'イタリア四半期失業率',
    )
    expect(translateEventTitle('Average Earnings Index 3m/y')).toBe(
      '平均賃金指数 3カ月前年比',
    )
    expect(translateEventTitle('Claimant Count Change')).toBe(
      '失業保険申請件数変化',
    )
    expect(translateEventTitle('HMRC Payrolls Change')).toBe(
      'HMRC給与雇用者数変化',
    )
    expect(translateEventTitle('ZEW Economic Sentiment')).toBe('ZEW景況感指数')
    expect(translateEventTitle('German ZEW Economic Sentiment')).toBe(
      'ドイツZEW景況感指数',
    )
    expect(translateEventTitle('Capacity Utilization Rate')).toBe('設備稼働率')
    expect(translateEventTitle('NAHB Housing Market Index')).toBe(
      'NAHB住宅市場指数',
    )
    expect(translateEventTitle('EU Economic Summit')).toBe('EU経済サミット')
    expect(translateEventTitle('Monetary Policy Summary')).toBe('金融政策要約')
    expect(translateEventTitle('BOE Inflation Letter')).toBe(
      '英中銀インフレ書簡',
    )
    expect(translateEventTitle('CBI Industrial Order Expectations')).toBe(
      'CBI製造業受注見通し',
    )
  })

  it('localizes governor and designate speech rows', () => {
    expect(translateEventTitle('BOE Gov Bailey Speaks')).toBe(
      '英中銀総裁 ベイリー 発言',
    )
    expect(
      translateEventTitle('ECB President-Designate Hernandez de Cos Speaks'),
    ).toBe('ECB次期総裁 エルナンデス・デコス 発言')
    expect(translateEventTitle('FOMC Member Barkin Speaks')).toBe(
      'FOMC委員 バーキン 発言',
    )
  })

  it('rebuilds Japanese titles from the English FF id', () => {
    expect(
      displayCalendarTitle({
        id: '1796686200-JPY-Average Cash Earnings y/y',
        title: 'Average Cash Earnings 前年比',
      }),
    ).toBe('現金給与総額 前年比')
    expect(
      displayCalendarTitle({
        id: '1796687400-JPY-Current Account',
        title: 'Current Account',
      }),
    ).toBe('経常収支')
    expect(displayCalendarCountry('USD')).toBe('米')
    expect(displayCalendarCountry('JPY')).toBe('日')
  })
})
