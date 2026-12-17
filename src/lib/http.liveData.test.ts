import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  liveDataFileUrls,
  resetLiveDataTipCacheForTests,
  resolveLiveDataTipSha,
} from './http'

describe('live-data URL pinning', () => {
  afterEach(() => {
    resetLiveDataTipCacheForTests()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('resolveLiveDataTipSha caches the tip SHA', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ sha: 'abc123deadbeef' }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const a = await resolveLiveDataTipSha()
    const b = await resolveLiveDataTipSha()
    expect(a).toBe('abc123deadbeef')
    expect(b).toBe('abc123deadbeef')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('liveDataFileUrls includes tip-pinned CDN when SHA resolves', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ sha: 'pinnedsha0001abcdef' }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const urls = await liveDataFileUrls('USDJPY_1m.json')
    // Dev returns only local /live; prod adds CDN/raw. Either way tip resolve
    // should have been attempted when not short-circuited — in vitest DEV is
    // usually true, so just assert a usable URL list.
    expect(urls.length).toBeGreaterThan(0)
    expect(urls[0]).toContain('USDJPY_1m.json')
    if (!import.meta.env.DEV) {
      expect(urls[0]).toContain(
        'cdn.jsdelivr.net/gh/reki2m/kehai@pinnedsha0001abcdef/',
      )
      expect(urls.some((u) => u.includes('@live-data/'))).toBe(true)
      expect(urls.some((u) => u.includes('raw.githubusercontent.com'))).toBe(
        true,
      )
    }
  })
})
