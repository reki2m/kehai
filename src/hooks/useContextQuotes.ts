/**
 * Related-watch live quotes: biquote WS for CFD indices/oil/gold,
 * Yahoo equity/index poll for NASDAQ (^NDX) / SOX (^SOX) / VIX / DXY / US10Y.
 */

import { useEffect, useRef, useState } from 'react'
import {
  BIQUOTE_SYMBOLS,
  fetchBiquoteQuote,
  subscribeBiquoteTicksMany,
} from '../lib/biquote'
import { CONTEXT_WATCH_IDS } from '../lib/contextWatch'
import {
  fetchLiveQuote,
  fetchYahooQuote,
  type LiveQuote,
} from '../lib/liveRates'
import type { PairId } from '../lib/pairs'

/** World equity / crypto — Yahoo cash symbols (or CI live-data), never CFD. */
const YAHOO_EQUITY_IDS: PairId[] = ['NASDAQ', 'SOX', 'BTC']

export interface ContextQuote extends LiveQuote {
  /** True while recent biquote WS ticks are flowing. */
  streaming?: boolean
}

const WS_FRESH_MS = 3_000
const POLL_WS_MS = 1_500
/** Yahoo / live-data equity — refresh often so related rail stays current. */
const POLL_REST_MS = 4_000
const REST_STALE_SEC = 8

function mergeQuote(
  prev: ContextQuote | undefined,
  next: ContextQuote,
): ContextQuote {
  if (!prev) return next
  // Prefer newer; keep streaming flag briefly if WS was live.
  if (next.at < prev.at - 1) {
    return {
      ...prev,
      streaming: prev.streaming && Date.now() / 1000 - prev.at < 8,
    }
  }
  return {
    ...next,
    streaming: next.streaming ?? prev.streaming,
  }
}

export function useContextQuotes(): Partial<Record<PairId, ContextQuote>> {
  const [quotes, setQuotes] = useState<Partial<Record<PairId, ContextQuote>>>(
    {},
  )
  const streamAtRef = useRef<Partial<Record<PairId, number>>>({})
  const restAtRef = useRef<Partial<Record<PairId, number>>>({})

  useEffect(() => {
    let cancelled = false
    const equitySet = new Set<PairId>(YAHOO_EQUITY_IDS)
    const streamIds = CONTEXT_WATCH_IDS.filter(
      (id) => BIQUOTE_SYMBOLS[id] && !equitySet.has(id),
    )
    const restIds = CONTEXT_WATCH_IDS.filter(
      (id) => !BIQUOTE_SYMBOLS[id] || equitySet.has(id),
    )

    function put(id: PairId, q: ContextQuote) {
      if (cancelled) return
      setQuotes((prev) => {
        const merged = mergeQuote(prev[id], q)
        if (
          prev[id]?.price === merged.price &&
          prev[id]?.at === merged.at &&
          prev[id]?.streaming === merged.streaming &&
          prev[id]?.source === merged.source
        ) {
          return prev
        }
        return { ...prev, [id]: merged }
      })
    }

    const stop = subscribeBiquoteTicksMany(streamIds, (id, q) => {
      streamAtRef.current[id] = Date.now()
      put(id, { ...q, streaming: true })
    })

    let wsInFlight = false
    let restInFlight = false

    async function pollWsBackup() {
      if (wsInFlight || cancelled) return
      wsInFlight = true
      try {
        await Promise.all(
          streamIds.map(async (id) => {
            const last = streamAtRef.current[id] ?? 0
            if (Date.now() - last < WS_FRESH_MS) return
            try {
              const q = await fetchBiquoteQuote(id, { allowStale: true })
              if (!q || cancelled) return
              put(id, {
                ...q,
                streaming: false,
                source: q.source === 'biquote' ? 'biquote' : q.source,
              })
            } catch {
              /* keep last */
            }
          }),
        )
      } finally {
        wsInFlight = false
      }
    }

    async function pollRest() {
      if (restInFlight || cancelled) return
      restInFlight = true
      try {
        const now = Date.now()
        for (const id of restIds) {
          if (cancelled) break
          const lastOk = restAtRef.current[id] ?? 0
          if (lastOk && now - lastOk < REST_STALE_SEC * 1000) continue
          try {
            // Nasdaq / SOX: Yahoo cash index first (世界の株価).
            const q = equitySet.has(id)
              ? (await fetchYahooQuote(id).catch(() => null)) ??
                (await fetchLiveQuote(id).catch(() => null))
              : await fetchLiveQuote(id)
            if (!q || cancelled) continue
            restAtRef.current[id] = Date.now()
            put(id, {
              ...q,
              streaming: false,
              source: equitySet.has(id)
                ? q.source.startsWith('Yahoo')
                  ? q.source
                  : `Yahoo株価 · ${q.source}`
                : q.source,
            })
          } catch {
            /* keep last */
          }
        }
      } finally {
        restInFlight = false
      }
    }

    void pollWsBackup()
    void pollRest()
    const wsId = window.setInterval(() => void pollWsBackup(), POLL_WS_MS)
    const restId = window.setInterval(() => void pollRest(), POLL_REST_MS)
    const watchId = window.setInterval(() => {
      const now = Date.now()
      setQuotes((prev) => {
        let changed = false
        const next = { ...prev }
        for (const id of streamIds) {
          const q = next[id]
          if (!q?.streaming) continue
          const last = streamAtRef.current[id] ?? 0
          if (now - last > 8_000) {
            next[id] = { ...q, streaming: false }
            changed = true
          }
        }
        return changed ? next : prev
      })
    }, 2_000)

    return () => {
      cancelled = true
      stop()
      window.clearInterval(wsId)
      window.clearInterval(restId)
      window.clearInterval(watchId)
    }
  }, [])

  return quotes
}
