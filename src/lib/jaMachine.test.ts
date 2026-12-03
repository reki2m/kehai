import { afterEach, describe, expect, it, vi } from 'vitest'
import { translateHeadlineLive } from './jaMachine'

describe('translateHeadlineLive', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('translates a free-form English post and keeps the Japanese source', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify([[['エヌビディアの需要は今日も強い', 'NVIDIA demand']]]),
          { status: 200 },
        ),
      ),
    )
    const ja = await translateHeadlineLive(
      'FirstSquawk · NVIDIA DEMAND REMAINS STRONG TODAY https://t.co/zzzzzzzz',
    )
    expect(ja.startsWith('ファーストスクワーク · ')).toBe(true)
    expect(ja).toContain('エヌビディアの需要は今日も強い')
    expect(ja).not.toMatch(/https?:|t\.co/)
  })
})
