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
 * - Prod: jsDelivr of live-data (raw.githubusercontent.com ignores ?t= and stays stale)
 */
const LIVE_DATA_CDN =
  'https://cdn.jsdelivr.net/gh/reki2m/kehai@live-data'
/** Fallback if jsDelivr lags. */
export const LIVE_DATA_RAW =
  'https://raw.githubusercontent.com/reki2m/kehai/live-data'

export function liveSnapshotUrl(pairId: string, timeframe: string): string {
  const bust = Date.now()
  if (import.meta.env.DEV) {
    const base = import.meta.env.BASE_URL || '/'
    return `${base}live/${pairId}_${timeframe}.json?t=${bust}`
  }
  return `${LIVE_DATA_CDN}/${pairId}_${timeframe}.json?t=${bust}`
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
