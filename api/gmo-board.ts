/**
 * GMO board proxy — API keys stay on the server.
 * Forwards to GMO_BROKER_PROXY_URL/board when set; otherwise 503.
 */

type Req = {
  method?: string
  query?: Record<string, string | string[] | undefined>
  headers: Record<string, string | string[] | undefined>
}

type Res = {
  setHeader: (k: string, v: string) => void
  status: (n: number) => Res
  json: (b: unknown) => void
  end: () => void
}

function cors(res: Res): void {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Cache-Control', 'no-store')
}

function proxyBase(): string | null {
  const u = process.env.GMO_BROKER_PROXY_URL?.trim()
  return u ? u.replace(/\/$/, '') : null
}

function proxyToken(): string | null {
  return process.env.GMO_BROKER_PROXY_TOKEN?.trim() || null
}

export default async function handler(req: Req, res: Res): Promise<void> {
  cors(res)
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  const pairRaw = req.query?.pair
  const pair = Array.isArray(pairRaw) ? pairRaw[0] : pairRaw
  if (pair !== 'USDJPY') {
    res.status(400).json({ error: 'pair は USDJPY のみ' })
    return
  }

  const base = proxyBase()
  if (!base) {
    res.status(503).json({
      error:
        'GMO気配プロキシ未設定: サーバに GMO_BROKER_PROXY_URL（と必要なら GMO_BROKER_PROXY_TOKEN）を設定してください。ブラウザにAPIキーは置きません。',
      code: 'GMO_PROXY_UNSET',
    })
    return
  }

  try {
    const headers: Record<string, string> = { Accept: 'application/json' }
    const tok = proxyToken()
    if (tok) headers.Authorization = `Bearer ${tok}`
    const upstream = await fetch(
      `${base}/board?pair=${encodeURIComponent(pair)}`,
      { headers },
    )
    const text = await upstream.text()
    let body: unknown = null
    try {
      body = JSON.parse(text)
    } catch {
      body = { error: text.slice(0, 200) }
    }
    res.status(upstream.status).json(body)
  } catch (e) {
    res.status(502).json({
      error: e instanceof Error ? e.message : 'upstream board error',
    })
  }
}
