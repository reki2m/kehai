/**
 * Live feed freshness — client quote age + CI meta.json age.
 * Stale feeds should warn; dead feeds should block new entries.
 */

export type FreshLevel = 'ok' | 'warn' | 'stale' | 'dead' | 'unknown'

export interface FreshStatus {
  level: FreshLevel
  /** Seconds since last successful quote apply (client). */
  quoteAgeSec: number | null
  /** Seconds since live-data meta.fetchedAt. */
  metaAgeSec: number | null
  label: string
  blocksEntry: boolean
}

/** No quote update → warn / stale / dead. */
export const QUOTE_WARN_SEC = 12
export const QUOTE_STALE_SEC = 30
export const QUOTE_DEAD_SEC = 90

/** CI live-data branch meta (cron can lag). */
export const META_WARN_SEC = 180
export const META_STALE_SEC = 600

export interface LiveMeta {
  fetchedAt: number
  ok: number
  fail: number
  health?: {
    usdjpyTickOk?: boolean
    failRate?: number
  }
  ticks?: Record<
    string,
    { fetchedAt: number; bid?: number; ask?: number; mid?: number }
  >
}

export function evaluateFreshness(input: {
  nowMs?: number
  lastQuoteAtMs: number | null
  metaFetchedAtSec: number | null
}): FreshStatus {
  const now = input.nowMs ?? Date.now()
  const quoteAgeSec =
    input.lastQuoteAtMs != null
      ? Math.max(0, (now - input.lastQuoteAtMs) / 1000)
      : null
  const metaAgeSec =
    input.metaFetchedAtSec != null
      ? Math.max(0, now / 1000 - input.metaFetchedAtSec)
      : null

  let level: FreshLevel = 'unknown'
  let label = 'レート鮮度不明'
  let blocksEntry = false

  if (quoteAgeSec != null) {
    if (quoteAgeSec >= QUOTE_DEAD_SEC) {
      level = 'dead'
      label = `レート停止 ${Math.round(quoteAgeSec)}秒`
      blocksEntry = true
    } else if (quoteAgeSec >= QUOTE_STALE_SEC) {
      level = 'stale'
      label = `レート劣化 ${Math.round(quoteAgeSec)}秒`
      blocksEntry = true
    } else if (quoteAgeSec >= QUOTE_WARN_SEC) {
      level = 'warn'
      label = `レート遅延 ${Math.round(quoteAgeSec)}秒`
    } else {
      level = 'ok'
      label = `レート鮮度 ${Math.round(quoteAgeSec)}秒`
    }
  }

  // Meta only escalates when quotes are missing or already degraded.
  if (metaAgeSec != null) {
    if (quoteAgeSec == null) {
      if (metaAgeSec >= META_STALE_SEC) {
        level = 'stale'
        label = `ライブデータ古い ${Math.round(metaAgeSec / 60)}分`
        blocksEntry = true
      } else if (metaAgeSec >= META_WARN_SEC) {
        level = level === 'ok' || level === 'unknown' ? 'warn' : level
        label = `CIデータ遅延 ${Math.round(metaAgeSec / 60)}分`
      } else if (level === 'unknown') {
        level = 'warn'
        label = 'レート未受信 · CIデータのみ'
      }
    } else if (
      metaAgeSec >= META_STALE_SEC &&
      (level === 'ok' || level === 'warn')
    ) {
      // Quotes flowing but archive branch rotting — advisory warn
      if (level === 'ok') {
        level = 'warn'
        label = `CIデータ古い ${Math.round(metaAgeSec / 60)}分 · レートは生きている`
      }
    }
  }

  if (level === 'unknown' && quoteAgeSec == null && metaAgeSec == null) {
    blocksEntry = false
  }

  return { level, quoteAgeSec, metaAgeSec, label, blocksEntry }
}

export function formatAgeSec(sec: number | null): string {
  if (sec == null || !Number.isFinite(sec)) return '—'
  if (sec < 60) return `${Math.round(sec)}秒前`
  return `${Math.round(sec / 60)}分前`
}
