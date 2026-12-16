import { afterEach, describe, expect, it, vi } from 'vitest'
import { scoreHeadlineImportance } from './newsFeed'
import {
  fetchOfficialXHeadlines,
  fetchSquawkXHeadlines,
  fetchXHeadlines,
  INDICATOR_RE,
  mergeDeskHeadlines,
  resetXFeedCache,
  xStatusesToHeadlines,
  type XAccount,
} from './xFeed'

const trump: XAccount = {
  handle: 'realDonaldTrump',
  path: 'id:25073877',
  label: 'トランプ',
  kind: 'vip',
  slots: 2,
  printSlots: 0,
}
const juice: XAccount = {
  handle: 'financialjuice',
  path: 'financialjuice',
  label: 'FJ',
  kind: 'print',
  slots: 0,
  printSlots: 2,
}

describe('xStatusesToHeadlines', () => {
  it('keeps every Trump post and scores market language as critical', () => {
    const [vote, tariff] = xStatusesToHeadlines(trump, [
      {
        id: '1',
        text: 'GET OUT AND VOTE for these Great Patriots!',
        created_timestamp: 1_700_000_000,
        url: 'https://x.com/realDonaldTrump/status/1',
      },
      {
        id: '2',
        text: 'We will put a huge tariff on China. The dollar will be strong.',
        created_timestamp: 1_700_000_100,
      },
    ])
    expect(vote?.title.startsWith('トランプ · GET OUT')).toBe(true)
    expect(vote?.source).toBe('X · トランプ')
    expect(scoreHeadlineImportance(vote!.title)).toBe(3)
    expect(scoreHeadlineImportance(tariff!.title)).toBe(5)
  })

  it('drops squawk chatter and keeps indicator prints', () => {
    const rows = xStatusesToHeadlines(juice, [
      {
        id: 'n',
        text: 'Nvidia CEO Huang: Megaspeed did not want us looking.',
        created_timestamp: 1_700_000_200,
      },
      {
        id: 'c',
        text: 'US CPI (YoY) ACTUAL 3.1% VS 2.9% EXPECTED',
        created_timestamp: 1_700_000_300,
      },
    ])
    expect(rows.map((h) => h.id)).toEqual(['x-c'])
    expect(scoreHeadlineImportance(rows[0]!.title)).toBe(5)
    expect(INDICATOR_RE.test('South Dakota unemployment rate in October')).toBe(
      true,
    )
  })

  it('labels reposts', () => {
    const [row] = xStatusesToHeadlines(trump, [
      {
        id: 'r',
        text: 'Energy dominance bill is on my desk.',
        created_timestamp: 10,
        reposted_by: { screen_name: 'realDonaldTrump' },
      },
    ])
    expect(row?.title).toContain('転送 ')
  })
})

describe('mergeDeskHeadlines', () => {
  it('puts a fresh X post ahead of older RSS and drops duplicate ids', () => {
    const x = xStatusesToHeadlines(trump, [
      { id: '9', text: 'Hello from X', created_timestamp: 500 },
    ])
    const rss = [
      {
        id: 'rss-1',
        time: 100,
        title: 'Reuters · ドル小動き',
        kind: 'headline' as const,
        source: 'Reuters',
      },
      { ...x[0]!, time: 400 },
    ]
    const merged = mergeDeskHeadlines(x, rss)
    expect(merged[0]?.id).toBe('x-9')
    expect(merged.filter((h) => h.id === 'x-9')).toHaveLength(1)
  })

  it('keeps Reuters Japan when squawk posts are newer', () => {
    const squawk: XAccount = {
      handle: 'FirstSquawk',
      path: 'id:1',
      label: 'FirstSquawk',
      kind: 'wire',
      slots: 1,
      printSlots: 2,
    }
    const wires: XAccount = {
      handle: 'ReutersJapan',
      path: 'id:2',
      label: 'ロイター',
      kind: 'wire',
      slots: 4,
      printSlots: 1,
    }
    const fast = xStatusesToHeadlines(
      squawk,
      Array.from({ length: 8 }, (_, i) => ({
        id: `s${i}`,
        text: `HUANG COMMENT ${i}`,
        created_timestamp: 2_000 + i,
      })),
    )
    const jp = xStatusesToHeadlines(wires, [
      {
        id: 'r1',
        text: '米11月ISM非製造指数、55.8に上昇',
        created_timestamp: 1_000,
      },
    ])
    const merged = mergeDeskHeadlines([...fast, ...jp], [])
    expect(merged.some((h) => h.id === 'x-r1')).toBe(true)
    expect(merged.filter((h) => h.source === 'X · FirstSquawk').length).toBeLessThanOrEqual(3)
    expect(scoreHeadlineImportance(jp[0]!.title)).toBe(5)
  })

  it('keeps an older squawk print above newer chatter', () => {
    const fast = xStatusesToHeadlines(
      {
        handle: 'FirstSquawk',
        path: 'id:1',
        label: 'FirstSquawk',
        kind: 'wire',
        slots: 1,
        printSlots: 2,
      },
      [
        ...Array.from({ length: 6 }, (_, i) => ({
          id: `c${i}`,
          text: `HUANG COMMENT ${i}`,
          created_timestamp: 3_000 + i,
        })),
        {
          id: 'print',
          text: 'US CPI YoY ACTUAL 3.1% VS 2.9% EXPECTED',
          created_timestamp: 1_000,
        },
      ],
    )
    const merged = mergeDeskHeadlines(fast, [])
    expect(merged.some((h) => h.id === 'x-print')).toBe(true)
    expect(merged[0]?.id).toBe('x-c5')
  })

  it('keeps a Trump post ahead of a newer wire', () => {
    const trumpPost = xStatusesToHeadlines(trump, [
      { id: 't1', text: 'A short note from the president.', created_timestamp: 1_000 },
    ])
    const wire = xStatusesToHeadlines(
      {
        handle: 'ReutersJapan',
        path: 'id:2',
        label: 'ロイター',
        kind: 'wire',
        slots: 4,
        printSlots: 1,
      },
      [{ id: 'w1', text: '市場は小動き', created_timestamp: 5_000 }],
    )
    const merged = mergeDeskHeadlines([...wire, ...trumpPost], [])
    expect(merged[0]?.source).toBe('X · トランプ')
  })
})

describe('fetchXHeadlines', () => {
  afterEach(() => {
    resetXFeedCache()
    vi.unstubAllGlobals()
  })

  it('keeps the last good page when the next poll is unchanged', async () => {
    const payload = {
      results: [
        {
          id: '42',
          text: 'Treasury yields are moving.',
          created_timestamp: 1_800_000_000,
          url: 'https://x.com/SecScottBessent/status/42',
        },
      ],
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (!url.includes('1889019333960998912') && !url.includes('25073877')) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 })
      }
      if (url.includes('since=')) {
        return new Response(null, { status: 204 })
      }
      return new Response(JSON.stringify(payload), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const first = await fetchXHeadlines()
    expect(first.some((h) => h.id === 'x-42')).toBe(true)
    const second = await fetchXHeadlines()
    expect(second.some((h) => h.id === 'x-42')).toBe(true)
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('since='))).toBe(
      true,
    )
  })

  it('reads Trump and Bessent without the since watermark', async () => {
    resetXFeedCache()
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (!url.includes('25073877') && !url.includes('1889019333960998912')) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 })
      }
      return new Response(
        JSON.stringify({
          results: [
            {
              id: url.includes('25073877') ? 't' : 'b',
              text: 'fresh post',
              created_timestamp: 1_800_000_100,
            },
          ],
        }),
        { status: 200 },
      )
    })
    vi.stubGlobal('fetch', fetchMock)
    const rows = await fetchOfficialXHeadlines()
    expect(rows.map((h) => h.id).sort()).toEqual(['x-b', 'x-t'])
    expect(fetchMock.mock.calls.every((c) => !String(c[0]).includes('since='))).toBe(
      true,
    )
  })

  it('falls back to /media when /statuses 5xxs for VIP', async () => {
    resetXFeedCache()
    const nowSec = Math.floor(Date.now() / 1000)
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (!url.includes('25073877') && !url.includes('1889019333960998912')) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 })
      }
      if (url.includes('/statuses')) {
        return new Response(
          JSON.stringify({ code: 500, results: [] }),
          { status: 500 },
        )
      }
      if (url.includes('/media')) {
        const id = url.includes('25073877') ? 'tm' : 'bm'
        return new Response(
          JSON.stringify({
            results: [
              {
                id,
                text: 'media fallback post',
                created_timestamp: nowSec - 60,
              },
              {
                id: `${id}-old`,
                text: 'stale media post',
                created_timestamp: nowSec - 30 * 24 * 60 * 60,
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const rows = await fetchOfficialXHeadlines()
    expect(rows.map((h) => h.id).sort()).toEqual(['x-bm', 'x-tm'])
    expect(rows.some((h) => h.id.endsWith('-old'))).toBe(false)
    expect(
      fetchMock.mock.calls.some((c) => String(c[0]).includes('/media')),
    ).toBe(true)
    // Media success must clear cooldown so the 1s VIP poll keeps running.
    const again = await fetchOfficialXHeadlines()
    expect(again.map((h) => h.id).sort()).toEqual(['x-bm', 'x-tm'])
  })

  it('reads squawk wires fresh, twelve posts at a time', async () => {
    resetXFeedCache()
    // Numeric id paths + handle paths for FXStreet / InvestingLive.
    const keys = [
      '3295423333',
      '2704294333',
      '59393368',
      '381696140',
      'FXStreetNews',
      'investingLive_',
    ]
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      const hit = keys.find((id) => url.includes(id))
      if (!hit) return new Response(JSON.stringify({ results: [] }), { status: 200 })
      return new Response(
        JSON.stringify({
          results: [
            {
              id: hit,
              text: 'US CPI YoY ACTUAL 3.1%',
              created_timestamp: 1_800_000_200,
            },
          ],
        }),
        { status: 200 },
      )
    })
    vi.stubGlobal('fetch', fetchMock)
    const rows = await fetchSquawkXHeadlines()
    expect(new Set(rows.map((h) => h.id))).toEqual(
      new Set(keys.map((id) => `x-${id}`)),
    )
    for (const call of fetchMock.mock.calls) {
      const url = String(call[0])
      expect(url.includes('since=')).toBe(false)
      if (keys.some((id) => url.includes(id))) expect(url.includes('count=12')).toBe(true)
    }
  })

  it('lists Trump as a VIP account ahead of wires', async () => {
    const { X_ACCOUNTS, OFFICIAL_X_LABELS } = await import('./xFeed')
    expect(X_ACCOUNTS[0]?.handle).toBe('realDonaldTrump')
    expect(X_ACCOUNTS[0]?.kind).toBe('vip')
    expect(OFFICIAL_X_LABELS).toContain('トランプ')
    expect(X_ACCOUNTS.some((a) => a.handle === 'federalreserve')).toBe(true)
    expect(X_ACCOUNTS.some((a) => a.handle === 'NickTimiraos')).toBe(true)
    expect(X_ACCOUNTS.some((a) => a.handle === 'JFXkobayashi')).toBe(true)
  })
})
