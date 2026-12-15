import { describe, expect, it, beforeEach, vi } from 'vitest'
import {
  buildLabContent,
  describeDiscordFailure,
  isValidWebhookUrl,
  buildExitContent,
  buildGoContent,
  buildReadyContent,
  discordWebhookHint,
  getDiscordPrefs,
  isDiscordOn,
  setDiscordOn,
  setDiscordWebhook,
  notifyDiscordExit,
  notifyDiscordReady,
  notifyDiscordGo,
  notifyDiscordTest,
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

  it('EXIT embeds cover TP / SL / TIME', () => {
    const tp = buildExitContent({
      pairLabel: 'ドル円',
      side: 'BUY',
      exit: 'TP',
      pnlPips: 24,
      entryPrice: 149.52,
      exitPrice: 149.76,
      digits: 3,
      slPips: 12,
      tpPips: 24,
      heldBars: 22,
      maxHoldBars: 75,
      sessionLabel: 'ロンドン',
    })
    expect(tp.content).toContain('EXIT TP')
    expect(tp.content).toContain('+24.0p')
    const tpFields = tp.embeds[0].fields as { name: string; value: string }[]
    expect(tpFields.find((f) => f.name === '損益')?.value).toBe('+24.0 pips')
    expect(tpFields.find((f) => f.name === '保有')?.value).toBe('22/75本')

    const sl = buildExitContent({
      pairLabel: 'ドル円',
      side: 'SELL',
      exit: 'SL',
      pnlPips: -12,
      entryPrice: 149.52,
      exitPrice: 149.64,
      digits: 3,
      slPips: 12,
      tpPips: 24,
      heldBars: 10,
      maxHoldBars: 75,
      sessionLabel: null,
    })
    expect(sl.content).toContain('EXIT SL')
    expect(sl.content).toContain('-12.0p')

    const time = buildExitContent({
      pairLabel: '豪ドル円',
      side: 'BUY',
      exit: 'TIME',
      pnlPips: 3.5,
      entryPrice: 97.12,
      exitPrice: 97.155,
      digits: 3,
      slPips: 12,
      tpPips: 24,
      heldBars: 75,
      maxHoldBars: 75,
      sessionLabel: 'NY',
      note: '時間切れ',
    })
    expect(time.content).toContain('EXIT TIME')
    expect(time.embeds[0].title).toContain('時間切れ')
    expect(time.embeds[0].description).toBe('時間切れ')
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
    expect(
      setDiscordWebhook('https://discord.com/api/webhooks/1/abcXYZ99'),
    ).toBe(true)
    expect(isDiscordOn()).toBe(true)
    expect(getDiscordPrefs().configured).toBe(true)
    expect(discordWebhookHint()).toContain('XYZ99')
  })

  it('remembers webhook across toggle off', () => {
    setDiscordWebhook('https://discord.com/api/webhooks/1/tokenRemember')
    setDiscordOn(false)
    expect(isDiscordOn()).toBe(false)
    expect(getDiscordPrefs().configured).toBe(true)
    expect(getDiscordPrefs().webhook).toContain('tokenRemember')
    setDiscordOn(true)
    expect(isDiscordOn()).toBe(true)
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

  it('posts EXIT TIME when enabled', async () => {
    setDiscordWebhook('https://discord.com/api/webhooks/1/abc')
    setDiscordOn(true)
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 })
    vi.stubGlobal('fetch', fetchMock)
    const ok = await notifyDiscordExit({
      pairLabel: 'ドル円',
      side: 'BUY',
      exit: 'TIME',
      pnlPips: 1.2,
      entryPrice: 149.5,
      exitPrice: 149.512,
      digits: 3,
      slPips: 12,
      tpPips: 24,
      heldBars: 75,
      maxHoldBars: 75,
      sessionLabel: 'ロンドン',
      note: '時間切れ',
    })
    expect(ok).toBe(true)
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(body.content).toContain('EXIT TIME')
  })

  it('notifyDiscordTest posts READY GO and exits', async () => {
    setDiscordWebhook('https://discord.com/api/webhooks/1/abc')
    setDiscordOn(true)
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 })
    vi.stubGlobal('fetch', fetchMock)
    vi.useFakeTimers()
    const pending = notifyDiscordTest()
    await vi.runAllTimersAsync()
    const r = await pending
    vi.useRealTimers()
    expect(r.ok).toBe(true)
    expect(r.results.map((x) => x.kind)).toEqual([
      'READY',
      'GO',
      'EXIT_TP',
      'EXIT_SL',
      'EXIT_TIME',
      'LAB',
    ])
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })
})

describe('discord webhook helpers', () => {
  it('accepts the standard and ptb/canary/versioned webhook URLs', () => {
    expect(isValidWebhookUrl('https://discord.com/api/webhooks/123456789/abc-DEF_1')).toBe(true)
    expect(isValidWebhookUrl('https://discordapp.com/api/webhooks/1/abc')).toBe(true)
    expect(isValidWebhookUrl('https://ptb.discord.com/api/webhooks/1/abc')).toBe(true)
    expect(isValidWebhookUrl('https://canary.discord.com/api/v10/webhooks/1/abc')).toBe(true)
    expect(isValidWebhookUrl('  https://discord.com/api/webhooks/1/abc  ')).toBe(true)
  })

  it('rejects non-webhook URLs and ones missing the token', () => {
    expect(isValidWebhookUrl('')).toBe(false)
    expect(isValidWebhookUrl('https://example.com/api/webhooks/1/abc')).toBe(false)
    expect(isValidWebhookUrl('https://discord.com/api/webhooks/1')).toBe(false)
    expect(isValidWebhookUrl('http://discord.com/api/webhooks/1/abc')).toBe(false)
  })

  it('lab payload respects Discord embed limits and has no empty fields', () => {
    for (const side of ['BUY', 'SELL'] as const) {
      for (const lagSec of [null, 4]) {
        const b = buildLabContent({
          side,
          ref: '160.500',
          stop: '160.620',
          target: '160.100',
          beTrigger: '160.400',
          beLock: '160.490',
          exitBy: '12:31',
          slPips: 12,
          tpPips: 40,
          beTrigPips: 10,
          beLockPips: 1,
          holdMin: 30,
          lagSec,
          test: true,
        })
        expect(b.content).toContain('利確+40p')
        expect(b.embeds[0]!.fields.some((f) => f.name.includes('利確'))).toBe(true)
        expect(b.content.length).toBeLessThanOrEqual(2000)
        const e = b.embeds[0]!
        expect(e.title.length).toBeLessThanOrEqual(256)
        expect(Number.isInteger(e.color)).toBe(true)
        expect(e.fields.length).toBeLessThanOrEqual(25)
        for (const f of e.fields) {
          expect(f.name.length).toBeGreaterThan(0)
          expect(f.name.length).toBeLessThanOrEqual(256)
          expect(f.value.length).toBeGreaterThan(0)
          expect(f.value.length).toBeLessThanOrEqual(1024)
        }
      }
    }
  })

  it('explains common failures in Japanese', () => {
    expect(describeDiscordFailure({ error: 'no_webhook' })).toContain('Webhook URL')
    expect(describeDiscordFailure({ status: 404, error: 'Unknown Webhook' })).toContain('無効')
    expect(describeDiscordFailure({ status: 429 })).toContain('送信制限')
    expect(describeDiscordFailure({ error: 'Failed to fetch' })).toContain('ブロック')
    expect(describeDiscordFailure({ error: 'discord_off' })).toContain('OFF')
  })
})
