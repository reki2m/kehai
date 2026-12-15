import { describe, expect, it } from 'vitest'
import {
  LAB_PRODUCT_NAME,
  labProductBanner,
  labProductPillars,
  labProductRulesLead,
} from './labProduct'

describe('labProduct', () => {
  it('names the personal ops product', () => {
    expect(LAB_PRODUCT_NAME).toContain('ラボ')
    expect(labProductBanner()).toContain('個人運用')
    expect(labProductBanner()).toContain('2020-26')
    expect(labProductRulesLead()).toContain('holdout合格')
  })

  it('lists the 9-target pillars', () => {
    const p = labProductPillars()
    expect(p.some((s) => s.includes('クラウド同期'))).toBe(true)
    expect(p.some((s) => s.includes('週次差分'))).toBe(true)
    expect(p.some((s) => s.includes('確認必須'))).toBe(true)
    expect(p.some((s) => s.includes('holdout合格'))).toBe(true)
    expect(p.some((s) => s.includes('帯内コア進化'))).toBe(true)
    expect(p.some((s) => s.includes('毎朝チェック'))).toBe(true)
    expect(p.some((s) => s.includes('2020-26'))).toBe(true)
  })
})
