import { describe, expect, it } from 'vitest'
import { sourceLabelJa, translateHeadline } from './jaHeadline'

describe('translateHeadline', () => {
  it('turns a squawk print into Japanese', () => {
    expect(
      translateHeadline('FirstSquawk · OIL INVENTORIES DRAW'),
    ).toBe('ファーストスクワーク · 原油在庫が減少')
  })

  it('turns a CPI actual line into Japanese', () => {
    const ja = translateHeadline(
      'DeItaone · US CPI (YoY) ACTUAL 3.1% VS 2.9% EXPECTED',
    )
    expect(ja.startsWith('デルタワン · ')).toBe(true)
    expect(ja).toContain('消費者物価指数')
    expect(ja).toContain('前年比')
    expect(ja).toContain('結果 3.1%')
    expect(ja).toContain('予想')
    expect(/[A-Za-z]{4,}/.test(ja)).toBe(false)
  })

  it('turns an official post into Japanese and keeps the name', () => {
    expect(translateHeadline('トランプ · Tariffs start Friday.')).toBe(
      'トランプ · 関税は金曜日から。',
    )
  })

  it('leaves an already Japanese wire alone', () => {
    expect(translateHeadline('ロイター · ドル小動き')).toBe(
      'ロイター · ドル小動き',
    )
  })
})

describe('sourceLabelJa', () => {
  it('renames squawk sources', () => {
    expect(sourceLabelJa('X · LiveSquawk')).toBe('X · ライブスクワーク')
    expect(sourceLabelJa('X · FJ')).toBe('X · フィナンシャルジュース')
    expect(sourceLabelJa('Reuters')).toBe('ロイター')
  })
})
