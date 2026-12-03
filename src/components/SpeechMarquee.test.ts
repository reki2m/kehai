import { describe, expect, it } from 'vitest'
import type { Headline } from '../lib/newsFeed'
import { officialBandItems, squawkBandItems } from './SpeechMarquee'

function post(partial: Partial<Headline> & Pick<Headline, 'id' | 'title' | 'source' | 'time'>): Headline {
  return { kind: 'headline', ...partial }
}

describe('officialBandItems', () => {
  const now = 1_700_000_000_000

  it('puts a post from the last five seconds on the band as 新着', () => {
    const items = officialBandItems(
      [
        post({
          id: 'x-1',
          source: 'X · トランプ',
          title: 'トランプ · Tariffs start Friday.',
          time: now / 1000 - 3,
        }),
        post({
          id: 'x-2',
          source: 'X · ロイター',
          title: 'ロイター · ドル小動き',
          time: now / 1000 - 5,
        }),
      ],
      now,
    )
    expect(items[0]?.text.startsWith('新着 トランプ｜関税は金曜日から')).toBe(true)
    expect(items.some((item) => item.text.includes('ロイター'))).toBe(false)
  })

  it('keeps a post that is already past five seconds, without the 新着 mark', () => {
    const items = officialBandItems(
      [
        post({
          id: 'x-aged',
          source: 'X · ベッセント',
          title: 'ベッセント · Yields moved.',
          time: now / 1000 - 30,
        }),
      ],
      now,
    )
    expect(items[0]?.text.startsWith('ベッセント｜金利が動いた')).toBe(true)
  })

  it('drops official posts older than the band window', () => {
    const items = officialBandItems(
      [
        post({
          id: 'x-old',
          source: 'X · ベッセント',
          title: 'ベッセント · Yields are calm.',
          time: now / 1000 - 40 * 60,
        }),
      ],
      now,
    )
    expect(items).toEqual([])
  })
})

describe('squawkBandItems', () => {
  const now = 1_700_000_000_000

  it('puts the latest squawk post on the band', () => {
    const items = squawkBandItems(
      [
        post({
          id: 'x-fs',
          source: 'X · FirstSquawk',
          title: 'FirstSquawk · OIL INVENTORIES DRAW',
          time: now / 1000 - 4,
        }),
      ],
      now,
    )
    expect(items[0]?.text.startsWith('新着 ファーストスクワーク｜原油在庫が減少')).toBe(true)
  })

  it('keeps chatter and untranslated English off the band', () => {
    const items = squawkBandItems(
      [
        post({
          id: 'x-chat',
          source: 'X · FirstSquawk',
          title: 'FirstSquawk · HUANG COMMENT about a private meeting today',
          time: now / 1000 - 2,
        }),
      ],
      now,
    )
    expect(items).toEqual([])
  })
})
