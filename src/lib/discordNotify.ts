/**
 * Discord webhook alerts for Peak READY, GO, and exits (TP/SL/TIME/BE).
 * Webhook URL stays in localStorage — never commit secrets.
 */

const WEBHOOK_KEY = 'kehai.discord.webhook'
const ON_KEY = 'kehai.discord.on'

/** Exit kinds for Discord (richer than sessionStats ExitKind). */
export type DiscordExitKind = 'TP' | 'SL' | 'TIME' | 'BE' | 'OTHER'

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

export type DiscordExitPayload = {
  pairLabel: string
  side: 'BUY' | 'SELL'
  exit: DiscordExitKind
  pnlPips: number
  entryPrice: number | null
  exitPrice: number | null
  digits: number
  slPips: number
  tpPips: number
  heldBars: number | null
  maxHoldBars: number | null
  sessionLabel: string | null
  note?: string
}

const EXIT_META: Record<
  DiscordExitKind,
  { emoji: string; title: string; color: number }
> = {
  TP: { emoji: '💚', title: '利確 TP', color: 0x3dd68c },
  SL: { emoji: '💔', title: '損切 SL', color: 0xf07167 },
  TIME: { emoji: '⏱️', title: '時間切れ', color: 0xe8c47c },
  BE: { emoji: '🔒', title: '建値ロック', color: 0x5eead4 },
  OTHER: { emoji: '📤', title: '決済', color: 0x94a3b8 },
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

function readStorage(key: string): string | null {
  if (typeof localStorage === 'undefined') return null
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string | null): boolean {
  if (typeof localStorage === 'undefined') return false
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return readStorage(key) === value
  } catch {
    return false
  }
}

/** Accepts discord.com / discordapp.com (incl. ptb./canary. and /api/vN/) webhook URLs. */
export function isValidWebhookUrl(url: string): boolean {
  return /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[\w-]+/i.test(
    url.trim(),
  )
}

export function getDiscordWebhook(): string {
  const stored = readStorage(WEBHOOK_KEY)?.trim() ?? ''
  return stored || envWebhook()
}

/** Persist webhook in this browser. Empty string clears. Returns false if storage write failed. */
export function setDiscordWebhook(url: string): boolean {
  const t = url.trim()
  if (!t) {
    writeStorage(ON_KEY, '0')
    return writeStorage(WEBHOOK_KEY, null)
  }
  const ok = writeStorage(WEBHOOK_KEY, t)
  // Remember as enabled whenever a URL is saved (toggle-off is separate).
  if (ok) writeStorage(ON_KEY, '1')
  return ok
}

export function isDiscordOn(): boolean {
  if (typeof localStorage === 'undefined') return Boolean(envWebhook())
  const flag = readStorage(ON_KEY)
  if (flag === '0') return false
  if (flag === '1') return true
  // Default on when a webhook is configured.
  return Boolean(getDiscordWebhook())
}

export function setDiscordOn(on: boolean): void {
  // Never wipe the webhook when toggling — only ON_KEY flips.
  writeStorage(ON_KEY, on ? '1' : '0')
}

export function getDiscordPrefs() {
  const webhook = getDiscordWebhook()
  return {
    on: isDiscordOn(),
    webhook,
    configured: Boolean(webhook),
  }
}

/** Short masked id for UI (“…abc123”) — full URL stays in localStorage only. */
export function discordWebhookHint(url = getDiscordWebhook()): string {
  if (!url) return ''
  const parts = url.split('/')
  const last = parts[parts.length - 1] ?? ''
  if (last.length < 6) return '保存済み'
  return `…${last.slice(-6)}`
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

export function buildExitContent(p: DiscordExitPayload): {
  content: string
  embeds: Record<string, unknown>[]
} {
  const meta = EXIT_META[p.exit]
  const dir = p.side === 'BUY' ? 'ロング' : 'ショート'
  const sign = p.pnlPips > 0 ? '+' : ''
  const pnl = `${sign}${fmtPips(p.pnlPips)}`
  const entry = fmtPrice(p.entryPrice, p.digits)
  const exitPx = fmtPrice(p.exitPrice, p.digits)
  const hold =
    p.heldBars != null && p.maxHoldBars != null
      ? `${p.heldBars}/${p.maxHoldBars}本`
      : p.heldBars != null
        ? `${p.heldBars}本`
        : '—'
  const content = `${meta.emoji} **EXIT ${p.exit}** · ${p.pairLabel} · ${pnl}p · ${dir}`
  return {
    content,
    embeds: [
      {
        title: `${meta.title} · ${dir} · ${p.pairLabel}`,
        color: meta.color,
        description: (p.note ?? '').slice(0, 180) || undefined,
        fields: [
          { name: '損益', value: `${pnl} pips`, inline: true },
          { name: '種別', value: p.exit, inline: true },
          {
            name: '保有',
            value: hold,
            inline: true,
          },
          { name: '建値', value: entry, inline: true },
          { name: '決済', value: exitPx, inline: true },
          {
            name: 'SL / TP',
            value: `${p.slPips} / ${p.tpPips}`,
            inline: true,
          },
          {
            name: 'セッション',
            value: p.sessionLabel ?? '—',
            inline: true,
          },
        ],
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

export type DiscordPostResult = {
  ok: boolean
  status?: number
  error?: string
}

async function postWebhook(
  body: { content: string; embeds: Record<string, unknown>[] },
  opts?: { force?: boolean },
): Promise<DiscordPostResult> {
  if (!opts?.force && !isDiscordOn()) {
    return { ok: false, error: 'discord_off' }
  }
  const url = getDiscordWebhook()
  if (!url || !isValidWebhookUrl(url)) {
    return { ok: false, error: 'no_webhook' }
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
    if (res.ok || res.status === 204) return { ok: true, status: res.status }
    let detail = ''
    try {
      detail = (await res.text()).slice(0, 160)
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      status: res.status,
      error: detail || `http_${res.status}`,
    }
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'fetch_failed',
    }
  }
}

export async function notifyDiscordReady(
  p: DiscordReadyPayload,
  opts?: { force?: boolean },
): Promise<boolean> {
  return (await postWebhook(buildReadyContent(p), opts)).ok
}

export async function notifyDiscordGo(
  p: DiscordGoPayload,
  opts?: { force?: boolean },
): Promise<boolean> {
  return (await postWebhook(buildGoContent(p), opts)).ok
}

/** Human hint for a failed post (shown in the DC test alert). */
export function describeDiscordFailure(r: {
  status?: number
  error?: string
}): string {
  const e = (r.error ?? '').toLowerCase()
  if (e === 'no_webhook') {
    return 'Webhook URLが未設定、または形式が違います（右クリックのDCで https://discord.com/api/webhooks/ID/TOKEN を貼り直し）'
  }
  if (e === 'discord_off') return 'Discord通知がOFFです（DCボタンでON）'
  if (r.status === 404 || e.includes('unknown webhook')) {
    return 'Webhookが無効か削除されています（Discordで再作成して貼り直し）'
  }
  if (r.status === 401 || r.status === 403) {
    return 'Webhookの認証に失敗（URLのTOKEN部分が欠けていないか確認）'
  }
  if (r.status === 429) return '送信制限に当たりました（数秒待って再テスト）'
  if (r.status && r.status >= 500) return 'Discord側の一時エラー（少し待って再テスト）'
  if (e.includes('failed to fetch') || e.includes('networkerror') || e.includes('load failed')) {
    return 'ブラウザから送信できません（広告ブロッカー・拡張機能・社内ネットワークでdiscord.comがブロックされていないか確認）'
  }
  return `${r.status ? `HTTP ${r.status} ` : ''}${r.error ?? '不明なエラー'}`
}

export interface DiscordLabPayload {
  side: 'BUY' | 'SELL'
  ref: string
  stop: string
  /** Optional take-profit guide price. */
  target?: string
  beTrigger: string
  beLock: string
  exitBy: string
  slPips: number
  tpPips?: number
  beTrigPips?: number
  beLockPips?: number
  holdMin: number
  lagSec: number | null
  /** Marks a manual test post. */
  test?: boolean
}

export function buildLabContent(p: DiscordLabPayload) {
  const dir = p.side === 'BUY' ? '買い' : '売り'
  const stopWay = p.side === 'BUY' ? '下' : '上'
  const tpWay = p.side === 'BUY' ? '上' : '下'
  const tag = p.test ? '（テスト）' : ''
  const tpPips = p.tpPips ?? 40
  const beTrig = p.beTrigPips ?? 10
  const beLock = p.beLockPips ?? 1
  const fields = [
    { name: '参考建値', value: p.ref, inline: true },
    {
      name: `損切 −${p.slPips}p`,
      value: `${p.stop}\n建値の${stopWay}に${p.slPips}p`,
      inline: true,
    },
    {
      name: `利確 +${tpPips}p`,
      value: `${p.target ?? '—'}\n建値の${tpWay}に${tpPips}p`,
      inline: true,
    },
    {
      name: `建値ロック +${beTrig}p`,
      value: `${p.beTrigger} 到達 → 損切を ${p.beLock}（建値+${beLock}p）へ`,
      inline: false,
    },
    { name: `手仕舞い (${p.holdMin}分)`, value: p.exitBy, inline: true },
    {
      name: 'データ遅れ',
      value: p.lagSec == null ? '—' : `${p.lagSec}秒`,
      inline: true,
    },
  ]
  return {
    content: `🧪 **ラボ ドンチャン逆張り ${dir}${tag}** · 損切−${p.slPips}p · 利確+${tpPips}p`,
    embeds: [
      {
        title: `USDJPY ${dir} — 成行${tag}`,
        color: p.side === 'BUY' ? 0x3dd68c : 0xf07167,
        fields,
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

/** Lab Donchian-fade signal — manual, market order within ~1 minute. */
export async function notifyDiscordLab(
  p: DiscordLabPayload,
  opts?: { force?: boolean },
): Promise<DiscordPostResult> {
  return postWebhook(buildLabContent(p), opts)
}

export async function notifyDiscordExit(
  p: DiscordExitPayload,
  opts?: { force?: boolean },
): Promise<boolean> {
  return (await postWebhook(buildExitContent(p), opts)).ok
}

/**
 * Smoke posts: READY → GO → TP → SL → TIME.
 * Spacing ≥700ms to stay under Discord webhook rate limits.
 * Use after webhook setup, turning DC on, or Shift+click DC.
 */
export async function notifyDiscordTest(): Promise<{
  ok: boolean
  results: { kind: string; ok: boolean; status?: number; error?: string }[]
}> {
  const results: {
    kind: string
    ok: boolean
    status?: number
    error?: string
  }[] = []
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const force = { force: true as const }

  if (!getDiscordWebhook()) {
    return {
      ok: false,
      results: [{ kind: 'READY', ok: false, error: 'no_webhook' }],
    }
  }
  // Ensure subsequent non-force notifies also pass while testing.
  setDiscordOn(true)

  const steps: { kind: string; run: () => Promise<DiscordPostResult> }[] = [
    {
      kind: 'READY',
      run: () =>
        postWebhook(
          buildReadyContent({
            pairLabel: 'ドル円（テスト）',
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
            reason: '通知テスト · READY',
          }),
          force,
        ),
    },
    {
      kind: 'GO',
      run: () =>
        postWebhook(
          buildGoContent({
            pairLabel: 'ドル円（テスト）',
            side: 'BUY',
            price: '149.520',
            bid: '149.515',
            ask: '149.525',
            slPips: 12,
            tpPips: 24,
            stopPrice: 149.4,
            takeProfitPrice: 149.76,
            digits: 3,
            grade: 'A',
            quality: 80,
            prime: false,
            sizeHint: 1,
            sessionLabel: 'ロンドン',
            reason: '通知テスト · GO',
          }),
          force,
        ),
    },
    {
      kind: 'EXIT_TP',
      run: () =>
        postWebhook(
          buildExitContent({
            pairLabel: 'ドル円（テスト）',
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
            note: '通知テスト · 利確',
          }),
          force,
        ),
    },
    {
      kind: 'EXIT_SL',
      run: () =>
        postWebhook(
          buildExitContent({
            pairLabel: 'ドル円（テスト）',
            side: 'BUY',
            exit: 'SL',
            pnlPips: -12,
            entryPrice: 149.52,
            exitPrice: 149.4,
            digits: 3,
            slPips: 12,
            tpPips: 24,
            heldBars: 18,
            maxHoldBars: 75,
            sessionLabel: 'ロンドン',
            note: '通知テスト · 損切',
          }),
          force,
        ),
    },
    {
      kind: 'EXIT_TIME',
      run: () =>
        postWebhook(
          buildExitContent({
            pairLabel: 'ドル円（テスト）',
            side: 'BUY',
            exit: 'TIME',
            pnlPips: 3.5,
            entryPrice: 149.52,
            exitPrice: 149.555,
            digits: 3,
            slPips: 12,
            tpPips: 24,
            heldBars: 75,
            maxHoldBars: 75,
            sessionLabel: 'ロンドン',
            note: '通知テスト · 時間切れ（75本）',
          }),
          force,
        ),
    },
    {
      kind: 'LAB',
      run: () =>
        postWebhook(
          buildLabContent({
            side: 'SELL',
            ref: '160.500',
            stop: '160.660',
            beTrigger: '160.400',
            beLock: '160.490',
            exitBy: '12:46',
            slPips: 16,
            holdMin: 45,
            lagSec: 4,
            test: true,
          }),
          force,
        ),
    },
  ]

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!
    const r = await step.run()
    results.push({
      kind: step.kind,
      ok: r.ok,
      status: r.status,
      error: r.error,
    })
    if (i < steps.length - 1) await pause(750)
  }

  return { ok: results.every((r) => r.ok), results }
}
