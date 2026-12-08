import { describe, expect, it } from 'vitest'
import { translateEventTitle } from './jaNews'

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
})
