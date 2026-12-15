import { describe, expect, it } from 'vitest'
import {
  buildNewsSpeechBriefSync,
  compressNewsFact,
  inferNewsOutcome,
} from './newsSpeechBrief'

describe('newsSpeechBrief', () => {
  it('never appends 以下略 and keeps fact short', () => {
    const long =
      '米消費者物価指数が予想を上回り、インフレ再加速の懸念が広がっている。' +
      '市場では利下げ観測が後退し、ドル買いが優勢になったとの見方が出ている。' +
      'さらに長期金利も上昇し、為替市場ではドル円の上値追いが意識されている。'
    const fact = compressNewsFact(long, 70)
    expect(fact).not.toMatch(/以下略/)
    expect(fact.length).toBeLessThanOrEqual(70)
    expect(fact.length).toBeGreaterThan(10)
  })

  it('states a concise USDJPY outcome for hot CPI', () => {
    const outcome = inferNewsOutcome('米CPIが予想を上回りインフレ加速')
    expect(outcome).toMatch(/ドル円/)
    expect(outcome).toMatch(/上がりやすい|下がりやすい|様子見/)
    expect(outcome.startsWith('結果、')).toBe(true)
  })

  it('maps risk-off tape to yen-buying pressure', () => {
    expect(inferNewsOutcome('地政学リスクで株安、VIX上昇')).toMatch(
      /下がりやすい/,
    )
  })

  it('builds speak line as fact + outcome without dumping the full blurb', () => {
    const brief = buildNewsSpeechBriefSync({
      title: 'Investing · US CPI rises more than forecast',
      summary:
        'Consumer prices accelerated last month, beating economist estimates and raising bets that the Federal Reserve will keep rates higher for longer amid sticky inflation.',
    })
    expect(brief.line).not.toMatch(/以下略/)
    expect(brief.line).toContain(brief.fact)
    expect(brief.line).toContain(brief.outcome)
    expect(brief.fact.length).toBeLessThan(120)
    expect(brief.outcome.startsWith('結果、')).toBe(true)
  })
})
