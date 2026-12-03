import { useEffect, useState } from 'react'
import { accountLabelJa, stripNewsUrls, translateHeadline } from './jaHeadline'

const KEEP = new Set([
  'ISM', 'PCE', 'ADP', 'API', 'USD', 'JPY', 'EUR', 'GBP', 'AUD', 'NZD', 'CAD',
  'CHF', 'XAU', 'VIX', 'DXY', 'WTI', 'UT', 'SSL', 'FOMC', 'ECB', 'BOJ', 'FRB',
  'CPI', 'PPI', 'GDP', 'PMI', 'NFP',
])

const mem = new Map<string, string>()
const inflight = new Map<string, Promise<string>>()
const order: string[] = []
const listeners = new Set<() => void>()

export function subscribeJa(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const MAX = 180
const LS = 'kehai.jaHeadline.v1'

function loadCache(): void {
  try {
    const raw = localStorage.getItem(LS)
    if (!raw) return
    const obj = JSON.parse(raw) as Record<string, string>
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v !== 'string') continue
      mem.set(k, v)
      order.push(k)
    }
  } catch {
    /* private mode or bad cache */
  }
}

loadCache()

function remember(key: string, value: string): void {
  mem.set(key, value)
  const at = order.indexOf(key)
  if (at >= 0) order.splice(at, 1)
  order.push(key)
  while (order.length > MAX) {
    const old = order.shift()
    if (old) mem.delete(old)
  }
  try {
    const obj: Record<string, string> = {}
    for (const k of order) obj[k] = mem.get(k) ?? ''
    localStorage.setItem(LS, JSON.stringify(obj))
  } catch {
    /* quota */
  }
  for (const listener of listeners) listener()
}

/** 辞書のあとにも英文が残るときだけ機械翻訳する。 */
export function needsMachine(text: string): boolean {
  const glossed = translateHeadline(text)
  const words = glossed.match(/[A-Za-z]{3,}/g) ?? []
  return words.some((w) => !KEEP.has(w.toUpperCase()))
}

function fixMt(text: string): string {
  return stripNewsUrls(text)
    .replace(/石油在庫/g, '原油在庫')
    .replace(/在庫の抽選/g, '在庫の減少')
    .replace(/在庫が抽選/g, '在庫が減少')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

async function googleJa(text: string): Promise<string> {
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ja&dt=t&q=' +
    encodeURIComponent(text.slice(0, 450))
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) })
  if (!res.ok) throw new Error(String(res.status))
  const data = (await res.json()) as unknown
  const row = Array.isArray(data) ? data[0] : null
  const parts = Array.isArray(row) ? row : []
  const out = parts
    .map((p) => (Array.isArray(p) ? String(p[0] ?? '') : ''))
    .join('')
    .trim()
  if (!out) throw new Error('empty')
  return fixMt(out)
}

function withLabel(title: string, body: string): string {
  const split = stripNewsUrls(title).match(/^(.+?)\s·\s([\s\S]+)$/)
  if (!split) return body
  const repost = /^転送\s/.test(split[2])
  return `${accountLabelJa(split[1])} · ${repost ? '転送 ' : ''}${body.replace(/^転送\s/, '')}`
}

/** 画面と読み上げ用。辞書で足りない英文は翻訳してキャッシュする。 */
export function translateHeadlineLive(title: string): Promise<string> {
  const key = stripNewsUrls(title.trim())
  const hit = mem.get(key)
  if (hit) return Promise.resolve(hit)
  if (!needsMachine(key)) {
    const ja = translateHeadline(key)
    remember(key, ja)
    return Promise.resolve(ja)
  }
  const pending = inflight.get(key)
  if (pending) return pending
  const job = (async () => {
    const split = key.match(/^(.+?)\s·\s([\s\S]+)$/)
    const body = split ? split[2] : key
    try {
      const jaBody = await googleJa(body)
      const ja = withLabel(key, jaBody)
      remember(key, ja)
      return ja
    } catch {
      return translateHeadline(key)
    }
  })().finally(() => {
    inflight.delete(key)
  })
  inflight.set(key, job)
  return job
}

export function cachedJa(title: string): string | undefined {
  return mem.get(stripNewsUrls(title.trim()))
}

/** 見出し一覧を日本語へ。翻訳が届いたら描き直す。 */
export function useJaHeadlines(titles: readonly string[]): {
  tick: number
  show: (title: string) => string
} {
  const [tick, setTick] = useState(0)
  const joined = titles.join('\u0001')
  useEffect(() => subscribeJa(() => setTick((n) => n + 1)), [])
  useEffect(() => {
    const list = joined ? joined.split('\u0001') : []
    let mounted = true
    const jobs = list.filter((t) => t && needsMachine(t) && !cachedJa(t))
    if (!jobs.length) return
    void Promise.all(jobs.map((t) => translateHeadlineLive(t))).then(() => {
      if (mounted) setTick((n) => n + 1)
    })
    return () => {
      mounted = false
    }
  }, [joined])
  return {
    tick,
    show: (title: string) => cachedJa(title) ?? translateHeadline(title),
  }
}
