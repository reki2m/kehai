/**
 * Related-watch live quotes:
 * - biquote WS (free) for oil/nikkei/dow/gold/DXY + USTEC(Nasdaq) + BTCUSD
 * - Yahoo / live-data poll for SOX / VIX / US10Y (and cash ^NDX / DX-Y overlay)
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

/** Cash-index overlay — keep Yahoo tip when fresh; biquote fills the gaps. */
const YAHOO_CASH_IDS: PairId[] = ['NASDAQ', 'SOX', 'DXY']
/** No free WS — REST / live-data only. */
const REST_ONLY_IDS: PairId[] = ['SOX', 'VIX', 'US10Y']

export interface ContextQuote extends LiveQuote {
  /** True while recent biquote WS ticks are flowing. */
  streaming?: boolean
}

const WS_FRESH_MS = 3_000
const POLL_WS_MS = 1_500
/** Yahoo / live-data — refresh often so related rail stays current. */
const POLL_REST_MS = 4_000
const REST_STALE_SEC = 8
/** Prefer cash Yahoo for Nasdaq while not older than this. */
const YAHOO_CASH_PREFER_SEC = 45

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

function preferCashYahoo(
  id: PairId,
  prev: ContextQuote | undefined,
  next: ContextQuote,
): ContextQuote {
  if (!YAHOO_CASH_IDS.includes(id)) return mergeQuote(prev, next)
  if (!prev) return next
  const now = Date.now() / 1000
  const prevYahoo = prev.source.startsWith('Yahoo')
  const nextYahoo = next.source.startsWith('Yahoo')
  if (prevYahoo && !nextYahoo && now - prev.at <= YAHOO_CASH_PREFER_SEC) {
    return {
      ...prev,
      streaming: next.streaming ?? prev.streaming,
    }
  }
  return mergeQuote(prev, next)
}

export function useContextQuotes(): Partial<Record<PairId, ContextQuote>> {
  const [quotes, setQuotes] = useState<Partial<Record<PairId, ContextQuote>>>(
    {},
  )
  const streamAtRef = useRef<Partial<Record<PairId, number>>>({})
  const restAtRef = useRef<Partial<Record<PairId, number>>>({})

  useEffect(() => {
    let cancelled = false
    const restOnly = new Set<PairId>(REST_ONLY_IDS)
    const cashSet = new Set<PairId>(YAHOO_CASH_IDS)
    const streamIds = CONTEXT_WATCH_IDS.filter(
      (id) => BIQUOTE_SYMBOLS[id] && !restOnly.has(id),
    )
    const restIds = CONTEXT_WATCH_IDS.filter(
      (id) => restOnly.has(id) || cashSet.has(id) || !BIQUOTE_SYMBOLS[id],
    )

    function put(id: PairId, q: ContextQuote) {
      if (cancelled) return
      setQuotes((prev) => {
        const merged = preferCashYahoo(id, prev[id], q)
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
      const source =
        id === 'NASDAQ'
          ? 'biquote USTEC'
          : id === 'BTC'
            ? 'biquote BTC'
            : id === 'DXY'
              ? 'biquote DXY'
              : q.source
      put(id, { ...q, source, streaming: true })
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
              const source =
                id === 'NASDAQ'
                  ? 'biquote USTEC'
                  : id === 'BTC'
                    ? 'biquote BTC'
                    : id === 'DXY'
                      ? 'biquote DXY'
                      : q.source === 'biquote'
                        ? 'biquote'
                        : q.source
              put(id, { ...q, streaming: false, source })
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
            const q = cashSet.has(id)
              ? (await fetchYahooQuote(id).catch(() => null)) ??
                (await fetchLiveQuote(id).catch(() => null))
              : await fetchLiveQuote(id)
            if (!q || cancelled) continue
            restAtRef.current[id] = Date.now()
            put(id, {
              ...q,
              streaming: false,
              source: cashSet.has(id)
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
