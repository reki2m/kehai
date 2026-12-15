import { describe, expect, it, vi, afterEach } from 'vitest'
import {
  LAB_AUTO_ORDER,
  buildLabOrderTicket,
  formatOrderConfirmSummary,
  placeLabGmoOrder,
} from './labBroker'

describe('labBroker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps auto-order hard off', () => {
    expect(LAB_AUTO_ORDER).toBe(false)
    const t = buildLabOrderTicket({
      side: 'BUY',
      refPrice: 150,
      stop: 149.88,
      target: 150.4,
      signalTime: 1000,
    })
    expect(t.auto).toBe(false)
  })

  it('refuses place without confirmedByUser', async () => {
    const t = buildLabOrderTicket({
      side: 'SELL',
      refPrice: 150,
      stop: 150.12,
      target: 149.6,
      signalTime: 2000,
    })
    const r = await placeLabGmoOrder({ ...t, confirmedByUser: false })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/確認/)
  })

  it('refuses place when auto flag sneaks in', async () => {
    const t = buildLabOrderTicket({
      side: 'BUY',
      refPrice: 150,
      stop: 149.88,
      target: 150.4,
      signalTime: 3000,
    })
    const r = await placeLabGmoOrder({
      ...t,
      confirmedByUser: true,
      // @ts-expect-error intentional abuse
      auto: true,
    })
    expect(r.ok).toBe(false)
  })

  it('posts confirmed ticket to proxy', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        brokerOrderId: 'gmo-1',
        fillPrice: 150.01,
        message: 'ok',
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const t = buildLabOrderTicket({
      side: 'BUY',
      refPrice: 150,
      stop: 149.88,
      target: 150.4,
      signalTime: 4000,
    })
    const r = await placeLabGmoOrder({ ...t, confirmedByUser: true })
    expect(r.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledOnce()
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(call[1].body)) as {
      confirmedByUser: boolean
      auto: boolean
    }
    expect(body.confirmedByUser).toBe(true)
    expect(body.auto).toBe(false)
  })

  it('formats confirm summary in Japanese', () => {
    const t = buildLabOrderTicket({
      side: 'BUY',
      refPrice: 150.5,
      stop: 150.38,
      target: 150.9,
      signalTime: 1,
    })
    expect(formatOrderConfirmSummary(t)).toContain('買い')
    expect(formatOrderConfirmSummary(t)).toContain('自動発注オフ')
  })
})
