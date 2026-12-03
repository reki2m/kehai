import { describe, expect, it } from 'vitest'
import type { Headline } from '../lib/newsFeed'
import { officialBandItems } from './SpeechMarquee'

function post(partial: Partial<Headline> & Pick<Headline, 'id' | 'title' | 'source' | 'time'>): Headline {
  return { kind: 'headline', ...partial }
}

describe('officialBandItems', () => {
  const now = 1_700_000_000_000

  it('puts a post from the last two minutes on the band as 新着', () => {
    const items = officialBandItems(
      [
        post({
          id: 'x-1',
          source: 'X · トランプ',
          title: 'トランプ · Tariffs start Friday.',
          time: now / 1000 - 30,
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
    expect(items[0]?.text.startsWith('新着 トランプ｜Tariffs')).toBe(true)
    expect(items.some((item) => item.text.includes('ロイター'))).toBe(false)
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
