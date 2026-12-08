import { describe, expect, it } from 'vitest'
import {
  isMarketVoiceHeadline,
  scoreHeadlineImportance,
  summarizeHeadline,
} from './newsFeed'

describe('scoreHeadlineImportance', () => {
  it('keeps ordinary FX blurbs low', () => {
    expect(scoreHeadlineImportance('ドルが小動き、円は様子見')).toBe(2)
    expect(scoreHeadlineImportance('欧州株が小幅高')).toBe(2)
  })

  it('marks only hard shocks as critical/high', () => {
    expect(scoreHeadlineImportance('日本政府が為替介入を実施との観測')).toBeGreaterThanOrEqual(4)
    expect(scoreHeadlineImportance('米雇用統計の結果でドル急騰')).toBeGreaterThanOrEqual(4)
  })

  it('keeps generic central-bank name mentions mid at most', () => {
    const n = scoreHeadlineImportance('FRB高官、経済について語る')
    expect(n).toBeLessThanOrEqual(3)
  })
})

describe('summarizeHeadline', () => {
  it('prefers RSS blurb over title echo', () => {
    const s = summarizeHeadline({
      title: '短い見出し',
      summary: '本文寄りの要約がここに入り、クリック後もデスク内で読める。',
      source: 'Reuters',
    })
    expect(s).toContain('本文寄りの要約')
    expect(s).not.toContain('未取得')
  })
})

describe('isMarketVoiceHeadline', () => {
  it('keeps FX, equity tape, and AI impact stories', () => {
    expect(isMarketVoiceHeadline('ForexLive · USDJPY rises after CPI')).toBe(true)
    expect(isMarketVoiceHeadline('ドル円が急騰、介入警戒')).toBe(true)
    expect(isMarketVoiceHeadline('欧州株が小幅高')).toBe(true)
    expect(isMarketVoiceHeadline('ナスダック急落、ハイテク株売り')).toBe(true)
    expect(isMarketVoiceHeadline('NVIDIA · AI chip demand jumps')).toBe(true)
    expect(isMarketVoiceHeadline('生成AI需要で半導体株が高い')).toBe(true)
  })

  it('rejects unrelated corporate blurbs', () => {
    expect(
      isMarketVoiceHeadline('Reuters · 豪産金ノーザン・スター、買収案拒否'),
    ).toBe(false)
    expect(
      isMarketVoiceHeadline('FirstSquawk · private meeting postponed'),
    ).toBe(false)
  })
})
