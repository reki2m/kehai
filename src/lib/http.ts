/** Dev uses Vite proxy; production prefers same-origin /live snapshots. */

/** Browser-safe RSS→JSON (corsproxy.io keyless is dead / 403). */
export function rss2jsonUrl(feedUrl: string): string {
  return `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feedUrl)}`
}

export function apiUrl(path: string): string {
  // path like /api/yahoo/v8/... or /api/ff/...
  if (import.meta.env.DEV) return path

  if (path.startsWith('/api/ff')) {
    // Faireconomy allows browser fetch; corsproxy keyless is dead (403).
    return `https://nfs.faireconomy.media${path.replace(/^\/api\/ff/, '')}`
  }
  // Yahoo is blocked in browser (403 via CORS relays). Use /live/*.json instead.
  // Prod RSS wires use rss2jsonUrl() inside newsFeed (not this helper).
  return path
}

/** Pages-bundled news snapshot (backup when live-data cron stalls). */
export function pagesNewsUrl(name: 'calendar' | 'headlines'): string {
  return `https://reki2m.github.io/kehai/live/${name}.json?t=${Date.now()}`
}

/**
 * Live snapshots:
 * - Dev: same-origin /live (Vite public/)
 * - Prod: pin jsDelivr to the live-data tip SHA (branch tags on orphan
 *   live-data stay stale for hours on both raw.githubusercontent and CDN).
 */
const LIVE_DATA_CDN = 'https://cdn.jsdelivr.net/gh/reki2m/kehai@live-data'
const LIVE_DATA_CDN_SHA = (sha: string) =>
  `https://cdn.jsdelivr.net/gh/reki2m/kehai@${sha}`
/** Fallback host when CDN misses. */
export const LIVE_DATA_RAW =
  'https://raw.githubusercontent.com/reki2m/kehai/live-data'

const TIP_TTL_MS = 90_000
let tipCache: { sha: string; at: number } | null = null
let tipInflight: Promise<string | null> | null = null

/** @internal vitest only */
export function resetLiveDataTipCacheForTests(): void {
  tipCache = null
  tipInflight = null
}

/** Resolve current `live-data` tip SHA (cached ~90s). */
export async function resolveLiveDataTipSha(): Promise<string | null> {
  const now = Date.now()
  if (tipCache && now - tipCache.at < TIP_TTL_MS) return tipCache.sha
  if (tipInflight) return tipInflight
  tipInflight = (async () => {
    try {
      const res = await fetch(
        'https://api.github.com/repos/reki2m/kehai/commits/live-data?per_page=1',
        {
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.timeout(5_000),
        },
      )
      if (!res.ok) return tipCache?.sha ?? null
      const data = (await res.json()) as { sha?: string }
      if (!data.sha) return tipCache?.sha ?? null
      tipCache = { sha: data.sha, at: Date.now() }
      return data.sha
    } catch {
      return tipCache?.sha ?? null
    } finally {
      tipInflight = null
    }
  })()
  return tipInflight
}

/** Prod URLs for one live-data file, freshest-first when tip SHA is known. */
export async function liveDataFileUrls(file: string): Promise<string[]> {
  const bust = Date.now()
  if (import.meta.env.DEV) {
    const base = import.meta.env.BASE_URL || '/'
    return [`${base}live/${file}?t=${bust}`]
  }
  const sha = await resolveLiveDataTipSha()
  const urls: string[] = []
  if (sha) urls.push(`${LIVE_DATA_CDN_SHA(sha)}/${file}?t=${bust}`)
  urls.push(`${LIVE_DATA_CDN}/${file}?t=${bust}`)
  urls.push(`${LIVE_DATA_RAW}/${file}?t=${bust}`)
  // SHA-pinned raw also bypasses branch-tag Fastly HIT on orphan pushes.
  if (sha) {
    urls.push(
      `https://raw.githubusercontent.com/reki2m/kehai/${sha}/${file}?t=${bust}`,
    )
  }
  urls.push(`${import.meta.env.BASE_URL || '/'}live/${file}?t=${bust}`)
  return urls
}

export function liveSnapshotUrl(pairId: string, timeframe: string): string {
  const bust = Date.now()
  if (import.meta.env.DEV) {
    const base = import.meta.env.BASE_URL || '/'
    return `${base}live/${pairId}_${timeframe}.json?t=${bust}`
  }
  return `${LIVE_DATA_CDN}/${pairId}_${timeframe}.json?t=${bust}`
}

/** Secondary CDN URL (branch tag — may lag; prefer liveDataFileUrls). */
export function liveSnapshotCdnUrl(pairId: string, timeframe: string): string {
  return `${LIVE_DATA_CDN}/${pairId}_${timeframe}.json?t=${Date.now()}`
}

export function liveNewsUrl(name: 'calendar' | 'headlines'): string {
  const bust = Date.now()
  if (import.meta.env.DEV) {
    const base = import.meta.env.BASE_URL || '/'
    return `${base}live/${name}.json?t=${bust}`
  }
  return `${LIVE_DATA_CDN}/${name}.json?t=${bust}`
}

/** Swissquote 等を CI が書いた最新ティック */
export function liveTickUrl(pairId: string): string {
  const bust = Date.now()
  if (import.meta.env.DEV) {
    const base = import.meta.env.BASE_URL || '/'
    return `${base}live/tick_${pairId}.json?t=${bust}`
  }
  return `${LIVE_DATA_CDN}/tick_${pairId}.json?t=${bust}`
}

export function liveTickCdnUrl(pairId: string): string {
  return `${LIVE_DATA_CDN}/tick_${pairId}.json?t=${Date.now()}`
}

/** CI live-data health stamp (fetchedAt / fail counts). */
export function liveMetaUrl(): string {
  const bust = Date.now()
  if (import.meta.env.DEV) {
    const base = import.meta.env.BASE_URL || '/'
    return `${base}live/meta.json?t=${bust}`
  }
  return `${LIVE_DATA_CDN}/meta.json?t=${bust}`
}

/** Bundled November+ archive (shipped with Pages build). */
export function histCandlesUrl(pairId: string, timeframe: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base}live/hist_${pairId}_${timeframe}.json?t=${Date.now()}`
}

/** Precomputed BUY/SELL markers for the archive window. */
export function histSignalsUrl(pairId: string, timeframe: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base}live/signals_${pairId}_${timeframe}.json?t=${Date.now()}`
}
