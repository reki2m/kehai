/**
 * Discord webhook alerts for Peak READY (with numbers) and GO entry.
 * Webhook URL stays in localStorage — never commit secrets.
 */

const WEBHOOK_KEY = 'kehai.discord.webhook'
const ON_KEY = 'kehai.discord.on'

export type DiscordReadyPayload = {
  pairLabel: string
  side: 'BUY' | 'SELL'
  mid: string
  bid: string
  ask: string
  entryPrice: number | null
  trailPips: number | null
  digits: number
  slPips: number
  tpPips: number
  grade: string
  quality: number
  progressPct: number
  missing: string[]
  sessionLabel: string | null
  reason: string
}

export type DiscordGoPayload = {
  pairLabel: string
  side: 'BUY' | 'SELL'
  price: string
  bid: string
  ask: string
  slPips: number
  tpPips: number
  stopPrice: number | null
  takeProfitPrice: number | null
  digits: number
  grade: string
  quality: number
  prime: boolean
  sizeHint: number
  sessionLabel: string | null
  reason: string
}

function envWebhook(): string {
  try {
    const v = (import.meta as ImportMeta & { env?: Record<string, string> }).env
      ?.VITE_DISCORD_WEBHOOK_URL
    return typeof v === 'string' ? v.trim() : ''
  } catch {
    return ''
  }
}

export function getDiscordWebhook(): string {
  if (typeof localStorage === 'undefined') return envWebhook()
  try {
    const stored = localStorage.getItem(WEBHOOK_KEY)?.trim() ?? ''
    return stored || envWebhook()
  } catch {
    return envWebhook()
  }
}

export function setDiscordWebhook(url: string): void {
  if (typeof localStorage === 'undefined') return
  const t = url.trim()
  if (!t) localStorage.removeItem(WEBHOOK_KEY)
  else localStorage.setItem(WEBHOOK_KEY, t)
}

export function isDiscordOn(): boolean {
  if (typeof localStorage === 'undefined') return Boolean(envWebhook())
  try {
    const flag = localStorage.getItem(ON_KEY)
    if (flag === '0') return false
    if (flag === '1') return true
    // Default on when a webhook is configured.
    return Boolean(getDiscordWebhook())
  } catch {
    return false
  }
}

export function setDiscordOn(on: boolean): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(ON_KEY, on ? '1' : '0')
}

export function getDiscordPrefs() {
  return {
    on: isDiscordOn(),
    webhook: getDiscordWebhook(),
    configured: Boolean(getDiscordWebhook()),
  }
}

function fmtPrice(n: number | null | undefined, digits: number): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toFixed(digits)
}

function fmtPips(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toFixed(digits)
}

/** Pure builders — tested without network. */
export function buildReadyContent(p: DiscordReadyPayload): {
  content: string
  embeds: Record<string, unknown>[]
} {
  const dir = p.side === 'BUY' ? '買い' : '売り'
  const entry = fmtPrice(p.entryPrice, p.digits)
  const trail = fmtPips(p.trailPips)
  const miss =
    p.missing.length > 0 ? p.missing.slice(0, 4).join(' · ') : 'ゲート充足'
  const content = `🟡 **READY ${p.side}** · ${p.pairLabel} · 目安 ${entry} · UT ${trail}p · 進捗 ${p.progressPct}%`
  return {
    content,
    embeds: [
      {
        title: `READY · ${dir} · ${p.pairLabel}`,
        color: p.side === 'BUY' ? 0x5eead4 : 0xe8c47c,
        description: p.reason.slice(0, 180),
        fields: [
          { name: '目安価格', value: entry, inline: true },
          { name: 'UTまで', value: `${trail} pips`, inline: true },
          { name: '進捗', value: `${p.progressPct}%`, inline: true },
          {
            name: 'SL / TP',
            value: `${p.slPips} / ${p.tpPips}`,
            inline: true,
          },
          {
            name: '品質',
            value: `${p.grade} (${p.quality})`,
            inline: true,
          },
          {
            name: 'セッション',
            value: p.sessionLabel ?? '—',
            inline: true,
          },
          {
            name: 'Bid / Mid / Ask',
            value: `${p.bid} / ${p.mid} / ${p.ask}`,
            inline: false,
          },
          { name: '残りゲート', value: miss, inline: false },
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

export function buildGoContent(p: DiscordGoPayload): {
  content: string
  embeds: Record<string, unknown>[]
} {
  const dir = p.side === 'BUY' ? 'ロング' : 'ショート'
  const stop = fmtPrice(p.stopPrice, p.digits)
  const tp = fmtPrice(p.takeProfitPrice, p.digits)
  const tier = p.prime || p.grade === 'S' || p.grade === 'A' ? '推奨' : '標準'
  const content = `🟢 **GO ${p.side}** · ${p.pairLabel} · ${p.price} · SL ${p.slPips} / TP ${p.tpPips} · ${tier}${p.grade}`
  return {
    content,
    embeds: [
      {
        title: `GO · ${dir} · ${p.pairLabel}`,
        color: p.side === 'BUY' ? 0x3dd68c : 0xf07167,
        description: p.reason.slice(0, 180),
        fields: [
          { name: '建値', value: p.price, inline: true },
          {
            name: 'SL / TP (pips)',
            value: `${p.slPips} / ${p.tpPips}`,
            inline: true,
          },
          {
            name: 'SL / TP 価格',
            value: `${stop} / ${tp}`,
            inline: true,
          },
          {
            name: '品質',
            value: `${tier} ${p.grade} (${p.quality})`,
            inline: true,
          },
          {
            name: 'ロット目安',
            value: String(p.sizeHint),
            inline: true,
          },
          {
            name: 'セッション',
            value: p.sessionLabel ?? '—',
            inline: true,
          },
          {
            name: 'Bid / Ask',
            value: `${p.bid} / ${p.ask}`,
            inline: false,
          },
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

async function postWebhook(
  body: { content: string; embeds: Record<string, unknown>[] },
): Promise<boolean> {
  if (!isDiscordOn()) return false
  const url = getDiscordWebhook()
  if (!url || !/^https:\/\/discord(?:app)?\.com\/api\/webhooks\//i.test(url)) {
    return false
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'KEHAI Peak',
        ...body,
      }),
    })
    return res.ok || res.status === 204
  } catch {
    return false
  }
}

export async function notifyDiscordReady(
  p: DiscordReadyPayload,
): Promise<boolean> {
  return postWebhook(buildReadyContent(p))
}

export async function notifyDiscordGo(p: DiscordGoPayload): Promise<boolean> {
  return postWebhook(buildGoContent(p))
}
