import { describe, expect, it, beforeEach, vi } from 'vitest'
import {
  buildGoContent,
  buildReadyContent,
  getDiscordPrefs,
  isDiscordOn,
  setDiscordOn,
  setDiscordWebhook,
  notifyDiscordReady,
  notifyDiscordGo,
} from './discordNotify'

describe('discordNotify builders', () => {
  it('READY embeds include trail, progress, SL/TP numbers', () => {
    const { content, embeds } = buildReadyContent({
      pairLabel: 'ドル円',
      side: 'BUY',
      mid: '149.520',
      bid: '149.515',
      ask: '149.525',
      entryPrice: 149.48,
      trailPips: 2.4,
      digits: 3,
      slPips: 12,
      tpPips: 24,
      grade: 'A',
      quality: 78,
      progressPct: 86,
      missing: ['UTフリップ'],
      sessionLabel: 'ロンドン',
      reason: '準備・買い',
    })
    expect(content).toContain('READY BUY')
    expect(content).toContain('2.4p')
    expect(content).toContain('86%')
    const fields = embeds[0].fields as { name: string; value: string }[]
    expect(fields.find((f) => f.name === '目安価格')?.value).toBe('149.480')
    expect(fields.find((f) => f.name === 'SL / TP')?.value).toBe('12 / 24')
    expect(fields.find((f) => f.name === '残りゲート')?.value).toContain(
      'UTフリップ',
    )
  })

  it('GO embeds include entry SL/TP prices', () => {
    const { content, embeds } = buildGoContent({
      pairLabel: 'ユーロ円',
      side: 'SELL',
      price: '162.340',
      bid: '162.335',
      ask: '162.345',
      slPips: 12,
      tpPips: 24,
      stopPrice: 162.46,
      takeProfitPrice: 162.1,
      digits: 3,
      grade: 'S',
      quality: 90,
      prime: true,
      sizeHint: 1,
      sessionLabel: 'NY',
      reason: 'Peak GO',
    })
    expect(content).toContain('GO SELL')
    expect(content).toContain('推奨S')
    const fields = embeds[0].fields as { name: string; value: string }[]
    expect(fields.find((f) => f.name === '建値')?.value).toBe('162.340')
    expect(fields.find((f) => f.name === 'SL / TP 価格')?.value).toContain(
      '162.460',
    )
  })
})

const mem = new Map<string, string>()

describe('discordNotify prefs + post', () => {
  beforeEach(() => {
    mem.clear()
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => {
          mem.set(k, v)
        },
        removeItem: (k: string) => {
          mem.delete(k)
        },
        clear: () => mem.clear(),
      },
    })
    vi.restoreAllMocks()
  })

  it('defaults on when webhook set', () => {
    setDiscordWebhook('https://discord.com/api/webhooks/1/abc')
    expect(isDiscordOn()).toBe(true)
    expect(getDiscordPrefs().configured).toBe(true)
    setDiscordOn(false)
    expect(isDiscordOn()).toBe(false)
  })

  it('posts READY when enabled', async () => {
    setDiscordWebhook('https://discord.com/api/webhooks/1/abc')
    setDiscordOn(true)
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 })
    vi.stubGlobal('fetch', fetchMock)
    const ok = await notifyDiscordReady({
      pairLabel: 'ドル円',
      side: 'BUY',
      mid: '149.5',
      bid: '149.5',
      ask: '149.5',
      entryPrice: 149.5,
      trailPips: 1,
      digits: 3,
      slPips: 12,
      tpPips: 24,
      grade: 'A',
      quality: 70,
      progressPct: 90,
      missing: [],
      sessionLabel: null,
      reason: 'ready',
    })
    expect(ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledOnce()
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.username).toBe('KEHAI Peak')
    expect(body.content).toContain('READY')
  })

  it('skips GO when off', async () => {
    setDiscordWebhook('https://discord.com/api/webhooks/1/abc')
    setDiscordOn(false)
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const ok = await notifyDiscordGo({
      pairLabel: 'ドル円',
      side: 'BUY',
      price: '149.5',
      bid: '149.5',
      ask: '149.5',
      slPips: 12,
      tpPips: 24,
      stopPrice: null,
      takeProfitPrice: null,
      digits: 3,
      grade: 'A',
      quality: 70,
      prime: false,
      sizeHint: 1,
      sessionLabel: null,
      reason: 'go',
    })
    expect(ok).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
