/**
 * Cross-device lab sync store (journal + learn + core).
 *
 * Auth: Authorization: Bearer <personal-sync-key>
 * Storage: Upstash Redis REST (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN).
 *
 * Without Redis env vars, returns 503 so the client can fall back to file sync.
 */

import { createHash } from 'node:crypto'

type Req = {
  method?: string
  headers: Record<string, string | string[] | undefined>
  body?: unknown
}

type Res = {
  setHeader: (k: string, v: string) => void
  status: (n: number) => Res
  json: (b: unknown) => void
  end: () => void
}

const MAX_BYTES = 1_500_000

function redisEnv(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim() ?? ''
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? ''
  if (!url || !token) return null
  return { url: url.replace(/\/$/, ''), token }
}

function bearer(req: Req): string | null {
  const h = req.headers.authorization
  const raw = Array.isArray(h) ? h[0] : h
  if (!raw) return null
  const m = /^Bearer\s+(.+)$/i.exec(raw.trim())
  return m?.[1]?.trim() || null
}

function slotKey(syncKey: string): string {
  const hash = createHash('sha256').update(syncKey, 'utf8').digest('hex')
  return `kehai:lab-sync:${hash}`
}

async function redisGet(
  env: { url: string; token: string },
  key: string,
): Promise<string | null> {
  const res = await fetch(`${env.url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${env.token}` },
  })
  if (!res.ok) throw new Error(`redis get ${res.status}`)
  const j = (await res.json()) as { result?: string | null }
  return j.result ?? null
}

async function redisSet(
  env: { url: string; token: string },
  key: string,
  value: string,
): Promise<void> {
  const pipe = await fetch(env.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(['SET', key, value]),
  })
  if (!pipe.ok) throw new Error(`redis set ${pipe.status}`)
}

function cors(res: Res): void {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,OPTIONS')
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type',
  )
  res.setHeader('Cache-Control', 'no-store')
}

export default async function handler(req: Req, res: Res): Promise<void> {
  cors(res)
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }

  const env = redisEnv()
  if (!env) {
    res.status(503).json({
      error:
        'クラウド同期未設定: Vercel に UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN を追加するか、ファイル同期を使ってください',
      code: 'SYNC_STORE_UNSET',
    })
    return
  }

  const key = bearer(req)
  if (!key || key.length < 16) {
    res.status(401).json({ error: '同期キーが必要です', code: 'NO_KEY' })
    return
  }

  const slot = slotKey(key)

  try {
    if (req.method === 'GET') {
      const raw = await redisGet(env, slot)
      if (raw == null) {
        res.status(404).json({ error: 'まだ同期データがありません', code: 'EMPTY' })
        return
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(raw)
      } catch {
        res.status(500).json({ error: '保存データが壊れています' })
        return
      }
      res.status(200).json(parsed)
      return
    }

    if (req.method === 'PUT') {
      const body = req.body
      const text =
        typeof body === 'string' ? body : JSON.stringify(body ?? {})
      if (text.length > MAX_BYTES) {
        res.status(413).json({ error: '同期データが大きすぎます' })
        return
      }
      let parsed: unknown
      try {
        parsed = typeof body === 'string' ? JSON.parse(body) : body
      } catch {
        res.status(400).json({ error: 'JSONが不正です' })
        return
      }
      if (
        typeof parsed !== 'object' ||
        parsed == null ||
        (parsed as { kind?: string }).kind !== 'lab-cloud-v1'
      ) {
        res.status(400).json({ error: 'lab-cloud-v1 ではありません' })
        return
      }
      await redisSet(env, slot, JSON.stringify(parsed))
      res.status(200).json({ ok: true, updatedAt: Date.now() })
      return
    }

    res.status(405).json({ error: 'Method not allowed' })
  } catch (e) {
    res.status(500).json({
      error: e instanceof Error ? e.message : 'sync error',
    })
  }
}
