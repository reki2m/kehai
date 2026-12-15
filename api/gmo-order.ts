/**
 * GMO order proxy — API keys stay on the server.
 * Requires confirmedByUser=true and auto=false. Never auto-fires.
 */

type Req = {
  method?: string
  body?: unknown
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
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS')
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
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  const body =
    typeof req.body === 'string'
      ? (JSON.parse(req.body) as Record<string, unknown>)
      : ((req.body ?? {}) as Record<string, unknown>)

  if (body.auto === true) {
    res.status(403).json({ error: '自動発注はオフ固定です', code: 'AUTO_OFF' })
    return
  }
  if (body.confirmedByUser !== true) {
    res.status(403).json({
      error: '確認なしでは発注できません',
      code: 'CONFIRM_REQUIRED',
    })
    return
  }
  if (body.pairId !== 'USDJPY') {
    res.status(400).json({ error: 'pairId は USDJPY のみ' })
    return
  }
  if (body.side !== 'BUY' && body.side !== 'SELL') {
    res.status(400).json({ error: 'side が不正です' })
    return
  }

  const base = proxyBase()
  if (!base) {
    res.status(503).json({
      error:
        'GMO発注プロキシ未設定: サーバに GMO_BROKER_PROXY_URL を設定してください。APIキーはサーバのみ。',
      code: 'GMO_PROXY_UNSET',
    })
    return
  }

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    }
    const tok = proxyToken()
    if (tok) headers.Authorization = `Bearer ${tok}`
    // Strip any client attempt to pass secrets
    const {
      apiKey: _k,
      apiSecret: _s,
      password: _p,
      token: _t,
      ...safe
    } = body as Record<string, unknown>
    void _k
    void _s
    void _p
    void _t
    const upstream = await fetch(`${base}/order`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...safe, auto: false, confirmedByUser: true }),
    })
    const text = await upstream.text()
    let parsed: unknown = null
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = { error: text.slice(0, 200) }
    }
    res.status(upstream.status).json(parsed)
  } catch (e) {
    res.status(502).json({
      error: e instanceof Error ? e.message : 'upstream order error',
    })
  }
}
