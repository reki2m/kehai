import {
  scoreHeadlineImportance,
  type Headline,
} from './newsFeed'
import { dedupeLearnedHeadlines } from './newsLearn'

/** Public FxEmbed timeline. CORS * so the desk can poll from the browser. */
const FX_API = 'https://api.fxtwitter.com/2/profile'

export type XAccountKind = 'vip' | 'wire' | 'print'

export interface XAccount {
  handle: string
  /**
   * FxEmbed path. Numeric ids are required for accounts whose screen name
   * intermittently 404s (FirstSquawk, BloombergJapan).
   */
  path: string
  /** Japanese rail label. */
  label: string
  kind: XAccountKind
  /** Latest non-release posts kept on the rail. */
  slots: number
  /** Release posts kept even when newer chatter fills the timeline. */
  printSlots: number
}

/**
 * Desk X watchlist.
 * - vip: Trump / Bessent (1s poll, pinned)
 * - wire: market movers + JP media (fast squawk subset)
 * - print: central banks + indicator specialists (release language only)
 */
export const X_ACCOUNTS: XAccount[] = [
  // VIP — Donald Trump kept first so market-moving posts stay on the rail.
  {
    handle: 'realDonaldTrump',
    path: 'id:25073877',
    label: 'トランプ',
    kind: 'vip',
    slots: 3,
    printSlots: 0,
  },
  {
    handle: 'SecScottBessent',
    path: 'id:1889019333960998912',
    label: 'ベッセント',
    kind: 'vip',
    slots: 2,
    printSlots: 0,
  },
  // Japanese wires
  {
    handle: 'ReutersJapan',
    path: 'id:119603478',
    label: 'ロイター',
    kind: 'wire',
    slots: 3,
    printSlots: 1,
  },
  {
    handle: 'BloombergJapan',
    path: 'id:145455082',
    label: 'ブルームバーグ',
    kind: 'wire',
    slots: 3,
    printSlots: 1,
  },
  {
    handle: 'nikkei',
    path: 'id:169480493',
    label: '日経',
    kind: 'wire',
    slots: 2,
    printSlots: 1,
  },
  // Market-moving squawk / FX media
  {
    handle: 'FirstSquawk',
    path: 'id:3295423333',
    label: 'FirstSquawk',
    kind: 'wire',
    slots: 2,
    printSlots: 2,
  },
  {
    handle: 'DeItaone',
    path: 'id:2704294333',
    label: 'DeItaone',
    kind: 'wire',
    slots: 2,
    printSlots: 2,
  },
  {
    handle: 'LiveSquawk',
    path: 'id:59393368',
    label: 'LiveSquawk',
    kind: 'wire',
    slots: 2,
    printSlots: 2,
  },
  {
    handle: 'financialjuice',
    path: 'id:381696140',
    label: 'FJ',
    kind: 'wire',
    slots: 2,
    printSlots: 2,
  },
  {
    handle: 'FXStreetNews',
    path: 'FXStreetNews',
    label: 'FXStreet',
    kind: 'wire',
    slots: 1,
    printSlots: 2,
  },
  {
    handle: 'investingLive_',
    path: 'investingLive_',
    label: 'InvestingLive',
    kind: 'wire',
    slots: 1,
    printSlots: 2,
  },
  // Central banks — primary sources (release / policy language only)
  {
    handle: 'federalreserve',
    path: 'federalreserve',
    label: 'FRB',
    kind: 'print',
    slots: 0,
    printSlots: 2,
  },
  {
    handle: 'ecb',
    path: 'ecb',
    label: 'ECB',
    kind: 'print',
    slots: 0,
    printSlots: 2,
  },
  {
    handle: 'Bank_of_Japan_j',
    path: 'Bank_of_Japan_j',
    label: '日銀',
    kind: 'print',
    slots: 0,
    printSlots: 2,
  },
  {
    handle: 'Bank_of_Japan_e',
    path: 'Bank_of_Japan_e',
    label: 'BOJ',
    kind: 'print',
    slots: 0,
    printSlots: 1,
  },
  // Analysts / reporters
  {
    handle: 'NickTimiraos',
    path: 'id:59603406',
    label: 'Timiraos',
    kind: 'wire',
    slots: 1,
    printSlots: 1,
  },
  {
    handle: 'kathylienfx',
    path: 'kathylienfx',
    label: 'KathyLien',
    kind: 'wire',
    slots: 1,
    printSlots: 0,
  },
  {
    handle: 'marcmakingsense',
    path: 'marcmakingsense',
    label: 'Chandler',
    kind: 'wire',
    slots: 1,
    printSlots: 0,
  },
  {
    handle: 'PipCzar',
    path: 'PipCzar',
    label: 'PipCzar',
    kind: 'wire',
    slots: 1,
    printSlots: 0,
  },
  {
    handle: 'JamesChenFX',
    path: 'JamesChenFX',
    label: 'JamesChen',
    kind: 'wire',
    slots: 1,
    printSlots: 0,
  },
  // Japanese FX commentators
  {
    handle: 'JFXkobayashi',
    path: 'JFXkobayashi',
    label: 'JFX小林',
    kind: 'wire',
    slots: 1,
    printSlots: 0,
  },
  {
    handle: 'KumiIshikawa_FX',
    path: 'KumiIshikawa_FX',
    label: '石川久美子',
    kind: 'wire',
    slots: 1,
    printSlots: 0,
  },
  {
    handle: 'yoshi_igu',
    path: 'yoshi_igu',
    label: '井口喜雄',
    kind: 'wire',
    slots: 1,
    printSlots: 0,
  },
  {
    handle: 'YENZOU',
    path: 'YENZOU',
    label: 'YEN蔵',
    kind: 'wire',
    slots: 1,
    printSlots: 0,
  },
]

/** These posts are the latest news: they stay ahead of wires and prints. */
export const OFFICIAL_X_LABELS = ['トランプ', 'ベッセント'] as const

/** Squawk / FX media polled on their own 5s timer (not behind RSS). */
export const SQUAWK_HANDLES = [
  'FirstSquawk',
  'DeItaone',
  'LiveSquawk',
  'financialjuice',
  'FXStreetNews',
  'investingLive_',
] as const

/** Labels used on headlines and on the band. */
export const SQUAWK_X_LABELS = [
  'FirstSquawk',
  'DeItaone',
  'LiveSquawk',
  'FJ',
  'FXStreet',
  'InvestingLive',
] as const

/** Japanese wires. Latest posts stay on the rail even when squawk is busy. */
export const WIRE_X_LABELS = ['ロイター', 'ブルームバーグ', '日経'] as const

/** Central-bank primary sources (pinned lightly when they print). */
export const CB_X_LABELS = ['FRB', 'ECB', '日銀', 'BOJ'] as const

/** Desk list length. Officials, wires, squawk, CB, and prints all fit. */
export const DESK_HEADLINE_LIMIT = 48

export function isSquawkPost(h: Headline): boolean {
  return SQUAWK_X_LABELS.some(
    (label) => h.source === `X · ${label}` || h.source === label,
  )
}

export function isOfficialPost(h: Headline): boolean {
  return OFFICIAL_X_LABELS.some((label) => h.source === `X · ${label}`)
}

/** Release / policy language. Print-only CB accounts and stat coloring. */
export const INDICATOR_RE =
  /\b(CPI|PPI|PCE|NFP|non-?farm|payrolls?|unemployment rate|jobless claims|initial claims|continuing claims|GDP|retail sales|ISM|PMI|durable goods|housing starts|building permits|ADP|consumer price|producer price|personal income|personal spending|trade balance|manufactured goods|JOLTS|average hourly|core inflation|natural gas|FOMC|interest rate decision|policy rate|rate (?:hike|cut|hold|decision)|leaves? rates? unchanged|federal funds)\b|雇用統計|失業率|求人|消費者物価|生産者物価|小売売上|住宅着工|耐久財|新規失業|天然ガス|政策金利|金利決定|金利据え置き|利上げ|利下げ|FOMC|決定会合|声明|ACTUAL\b|実績/i

export interface XStatus {
  id?: string
  text?: string
  raw_text?: string
  url?: string
  created_timestamp?: number
  reposted_by?: { screen_name?: string } | null
}

const cache = new Map<string, Headline[]>()
const sinceSec = new Map<string, number>()

export function resetXFeedCache(): void {
  cache.clear()
  sinceSec.clear()
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function xTitle(account: XAccount, text: string, repost: boolean): string {
  const body = oneLine(text).slice(0, 180)
  const relay = repost ? '転送 ' : ''
  return `${account.label} · ${relay}${body}`
}

/** Wires and VIP keep every post. Print accounts keep releases only. */
export function xStatusesToHeadlines(
  account: XAccount,
  posts: XStatus[],
): Headline[] {
  const out: Headline[] = []
  for (const post of posts) {
    const text = oneLine(post.text || post.raw_text || '')
    if (!text || !post.id) continue
    if (account.kind === 'print' && !INDICATOR_RE.test(text)) continue
    const title = xTitle(account, text, Boolean(post.reposted_by))
    const time = Number(post.created_timestamp)
    out.push({
      id: `x-${post.id}`,
      time: Number.isFinite(time) ? time : Math.floor(Date.now() / 1000),
      title,
      link: post.url || `https://x.com/${account.handle}/status/${post.id}`,
      kind: 'headline',
      source: `X · ${account.label}`,
      summary: text,
      importance: scoreHeadlineImportance(title),
    })
  }
  return out
}

export function isReleaseHeadline(h: Headline): boolean {
  if ((h.importance ?? 0) >= 5) return true
  return INDICATOR_RE.test(`${h.summary ?? ''} ${h.title}`.normalize('NFKC'))
}

function mergeAccount(handle: string, fresh: Headline[]): void {
  const prev = cache.get(handle) ?? []
  const seen = new Set<string>()
  const prints: Headline[] = []
  const rest: Headline[] = []
  for (const h of [...fresh, ...prev].sort((a, b) => b.time - a.time)) {
    if (seen.has(h.id)) continue
    seen.add(h.id)
    if (isReleaseHeadline(h)) {
      if (prints.length < 8) prints.push(h)
    } else if (rest.length < 8) {
      rest.push(h)
    }
  }
  cache.set(handle, [...prints, ...rest])
}

/** Soft backoff after 404/5xx so the console is not flooded. */
const pathCooldownUntil = new Map<string, number>()

/**
 * FxEmbed timeline endpoints that share the same `results` shape.
 * `/statuses` is preferred; when it 5xxs (common for VIP), `/media` still
 * returns recent posts with media and keeps the rail moving.
 */
const FX_TIMELINE_ENDS = ['statuses', 'media'] as const

/** Media timelines can be months stale — only keep recent enough posts. */
const MEDIA_FALLBACK_MAX_AGE_SEC = 7 * 24 * 60 * 60

async function fetchFxTimeline(
  path: string,
  end: (typeof FX_TIMELINE_ENDS)[number],
  opts: { count: number; since?: number; timeoutMs: number },
): Promise<Response> {
  const url = new URL(`${FX_API}/${path}/${end}`)
  url.searchParams.set('count', String(opts.count))
  // `since` is statuses-only; media ignores/filters oddly, so skip it there.
  if (end === 'statuses' && opts.since) {
    url.searchParams.set('since', String(opts.since))
  }
  return fetch(url, { signal: AbortSignal.timeout(opts.timeoutMs) })
}

function filterMediaFallback(posts: XStatus[]): XStatus[] {
  const floor = Math.floor(Date.now() / 1000) - MEDIA_FALLBACK_MAX_AGE_SEC
  return posts.filter((post) => {
    const t = Number(post.created_timestamp)
    return Number.isFinite(t) && t >= floor
  })
}

async function pullPath(
  account: XAccount,
  path: string,
  fresh = false,
  count?: number,
): Promise<'ok' | 'miss' | 'fail'> {
  const coolKey = `${account.handle}:${path}`
  const coolUntil = pathCooldownUntil.get(coolKey) ?? 0
  if (Date.now() < coolUntil) return 'miss'

  const since = fresh ? undefined : sinceSec.get(account.handle)
  const want = count ?? (fresh ? 3 : account.kind === 'vip' ? 8 : 20)
  const timeoutMs = fresh ? 2_500 : 8_000

  let lastStatus = 0
  let networkFail = false
  let sawEmptyOk = false
  for (const end of FX_TIMELINE_ENDS) {
    let res: Response
    try {
      res = await fetchFxTimeline(path, end, {
        count: want,
        since: end === 'statuses' ? since : undefined,
        timeoutMs,
      })
    } catch {
      networkFail = true
      continue
    }
    lastStatus = res.status
    if (res.status === 204) {
      pathCooldownUntil.delete(coolKey)
      return 'ok'
    }
    if (!res.ok) continue
    let data: { results?: XStatus[] }
    try {
      data = (await res.json()) as { results?: XStatus[] }
    } catch {
      networkFail = true
      continue
    }
    const raw = Array.isArray(data.results) ? data.results : []
    const posts = end === 'media' ? filterMediaFallback(raw) : raw
    if (posts.length === 0) {
      sawEmptyOk = end === 'statuses' || raw.length === 0
      // Empty /statuses without a since watermark → try /media.
      if (end === 'statuses' && (fresh || since == null)) continue
      if (end === 'media') continue
      pathCooldownUntil.delete(coolKey)
      return 'ok'
    }
    pathCooldownUntil.delete(coolKey)
    mergeAccount(account.handle, xStatusesToHeadlines(account, posts))
    let maxT = since ?? 0
    for (const post of posts) {
      const t = Number(post.created_timestamp)
      if (Number.isFinite(t) && t > maxT) maxT = t
    }
    if (maxT > 0) sinceSec.set(account.handle, maxT)
    return 'ok'
  }

  if (sawEmptyOk) {
    pathCooldownUntil.delete(coolKey)
    return 'ok'
  }
  if (networkFail && lastStatus === 0) {
    pathCooldownUntil.set(coolKey, Date.now() + 30_000)
    return 'fail'
  }
  // 404/5xx on every endpoint: long cooldown so VIP 1s polls do not flood.
  const wait = lastStatus >= 500 ? 180_000 : 120_000
  pathCooldownUntil.set(coolKey, Date.now() + wait)
  return 'miss'
}

async function pullAccount(
  account: XAccount,
  fresh = false,
  count?: number,
): Promise<void> {
  const first = await pullPath(account, account.path, fresh, count)
  if (first === 'ok') return
  // Numeric id paths are authoritative — do not double-hit the handle on 404.
  if (account.path.startsWith('id:')) return
  if (account.path !== account.handle) {
    await pullPath(account, account.handle, fresh, count)
  }
}

/** True when every path for this account is in soft backoff. */
export function isXAccountCooling(handle: string): boolean {
  const now = Date.now()
  const account = X_ACCOUNTS.find((a) => a.handle === handle)
  if (!account) return false
  const paths = new Set([account.path])
  if (!account.path.startsWith('id:')) paths.add(account.handle)
  return [...paths].every(
    (path) => (pathCooldownUntil.get(`${handle}:${path}`) ?? 0) > now,
  )
}

/** Skip VIP 1s poll when both officials are cooling. */
export function areOfficialXCooling(): boolean {
  const vips = X_ACCOUNTS.filter((a) => a.kind === 'vip')
  return vips.length > 0 && vips.every((a) => isXAccountCooling(a.handle))
}

function cachedHeadlines(): Headline[] {
  return [...cache.values()]
    .flat()
    .sort(
      (a, b) =>
        b.time - a.time || (b.importance ?? 0) - (a.importance ?? 0),
    )
}

/** Latest watched posts. A failed account keeps its previous page. */
export async function fetchXHeadlines(): Promise<Headline[]> {
  await Promise.all(X_ACCOUNTS.map((account) => pullAccount(account)))
  return cachedHeadlines()
}

/**
 * Trump and Bessent only, ignoring the since-watermark.
 * Polled every second so a new post can reach the band inside 5 seconds.
 */
export async function fetchOfficialXHeadlines(): Promise<Headline[]> {
  const officials = X_ACCOUNTS.filter((account) => account.kind === 'vip')
  await Promise.all(officials.map((account) => pullAccount(account, true)))
  return cachedHeadlines()
}

/** FirstSquawk, DeItaone, LiveSquawk, FinancialJuice. Fresh page every 5 seconds. */
export async function fetchSquawkXHeadlines(): Promise<Headline[]> {
  const wires = X_ACCOUNTS.filter((account) =>
    (SQUAWK_HANDLES as readonly string[]).includes(account.handle),
  )
  await Promise.all(wires.map((account) => pullAccount(account, true, 12)))
  return cachedHeadlines()
}

/** Strip desk labels so the same story from two wires collapses. */
const DEDUPE_LABEL_RE =
  /^(Reuters|FJ|ForexLive|Investing|FirstSquawk|DeItaone|LiveSquawk|FXStreet|InvestingLive|Timiraos|KathyLien|Chandler|PipCzar|JamesChen|FRB|ECB|日銀|BOJ|JFX小林|石川久美子|井口喜雄|YEN蔵|トランプ|ベッセント|ロイター|ブルームバーグ|日経)\s*·\s*/i

function dedupeKey(h: Headline): string {
  // Prefer stable X status ids; otherwise normalize title across labels.
  if (h.id.startsWith('x-')) return h.id
  return h.title.replace(DEDUPE_LABEL_RE, '').trim().toLowerCase()
}

/**
 * Keep a fixed number of posts per account so FirstSquawk cannot fill the rail.
 * Indicator-colored posts can still take a leftover slot.
 */
export function mergeDeskHeadlines(
  xPosts: Headline[],
  rss: Headline[],
): Headline[] {
  const seen = new Set<string>()
  const out: Headline[] = []
  const push = (h: Headline) => {
    const key = dedupeKey(h)
    if (seen.has(key)) return
    seen.add(key)
    out.push(h)
  }

  for (const account of X_ACCOUNTS) {
    const rows = xPosts
      .filter((h) => h.source === `X · ${account.label}`)
      .sort((a, b) => b.time - a.time)
    const prints = rows.filter((h) => isReleaseHeadline(h))
    const chatter = rows.filter((h) => !isReleaseHeadline(h))
    for (const h of prints.slice(0, account.printSlots)) push(h)
    for (const h of chatter.slice(0, account.slots)) push(h)
  }

  // Fast RSS wires — reserved slots so X chatter cannot bury them.
  for (const source of ['FJ', 'ForexLive', 'Investing'] as const) {
    const rows = rss
      .filter((h) => h.source === source)
      .sort((a, b) => b.time - a.time)
    const prints = rows.filter((h) => isReleaseHeadline(h))
    const chatter = rows.filter((h) => !isReleaseHeadline(h))
    const printN = source === 'Investing' ? 3 : 2
    const chatN = source === 'ForexLive' ? 3 : 2
    for (const h of prints.slice(0, printN)) push(h)
    for (const h of chatter.slice(0, chatN)) push(h)
  }

  for (const h of [...rss].sort((a, b) => b.time - a.time)) {
    if (out.length >= DESK_HEADLINE_LIMIT) break
    push(h)
  }

  // Dedupe first (may reorder by arrival), then pin VIPs / prints for the rail.
  return pinDeskHeadlines(dedupeLearnedHeadlines(out)).slice(
    0,
    DESK_HEADLINE_LIMIT,
  )
}

function latestOf(
  items: Headline[],
  labels: readonly string[],
  perLabel: number,
  byTime: (a: Headline, b: Headline) => number,
): Headline[] {
  return labels
    .flatMap((label) =>
      items
        .filter((h) => h.source === `X · ${label}` || h.source === label)
        .sort(byTime)
        .slice(0, perLabel),
    )
    .sort(byTime)
}

/** Officials, JP wires, squawk, CB prints, then other releases, then the rest. */
export function pinDeskHeadlines(items: Headline[], releaseLimit = 5): Headline[] {
  const byTime = (a: Headline, b: Headline) =>
    b.time - a.time || (b.importance ?? 0) - (a.importance ?? 0)
  const officials = items.filter((h) => isOfficialPost(h)).sort(byTime)
  const wires = latestOf(items, WIRE_X_LABELS, 2, byTime)
  const squawk = latestOf(items, SQUAWK_X_LABELS, 1, byTime)
  const cb = latestOf(items, CB_X_LABELS, 1, byTime)
  const frontIds = new Set(
    [...officials, ...wires, ...squawk, ...cb].map((h) => h.id),
  )
  const pinned = items
    .filter((h) => !frontIds.has(h.id) && isReleaseHeadline(h))
    .sort(byTime)
    .slice(0, releaseLimit)
  const pinnedIds = new Set(pinned.map((h) => h.id))
  const rest = items
    .filter((h) => !frontIds.has(h.id) && !pinnedIds.has(h.id))
    .sort(byTime)
  return [...officials, ...wires, ...squawk, ...cb, ...pinned, ...rest]
}
