import { describe, expect, it } from 'vitest'
import { formatMoverSpeechLine } from './voice'

describe('formatMoverSpeechLine', () => {
  it('reads percent with decimals instead of 約0', () => {
    const line = formatMoverSpeechLine({
      pairLabel: 'ナスダック',
      direction: 'UP',
      movePct: 0.41,
      windowMin: 5,
      summary: 'ハイテク株の買い',
    })
    expect(line).toContain('5分で0.41パーセント急騰')
    expect(line).not.toMatch(/約0(?!\.)/)
    expect(line).not.toContain('変動警告')
  })

  it('keeps two decimals for small moves', () => {
    expect(
      formatMoverSpeechLine({
        pairLabel: '原油 WTI',
        direction: 'DOWN',
        movePct: 0.08,
        windowMin: 5,
      }),
    ).toContain('5分で0.08パーセント急落')
  })

  it('speaks VIX as 恐怖指数 without English letters', () => {
    const line = formatMoverSpeechLine({
      pairLabel: '恐怖指数 VIX',
      direction: 'UP',
      movePct: 1.2,
      windowMin: 5,
    })
    expect(line.startsWith('恐怖指数。')).toBe(true)
    expect(line).not.toMatch(/VIX/i)
  })
})
