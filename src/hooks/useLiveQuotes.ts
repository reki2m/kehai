/**
 * Live mid/BBO subscription — biquote WS + REST fallback.
 */

import { useEffect, useRef } from 'react'
import { BIQUOTE_SYMBOLS, subscribeBiquoteTicks } from '../lib/biquote'
import {
  applyLiveTick,
  fetchLiveQuote,
  type LiveQuote,
} from '../lib/liveRates'
import type { Candle } from '../lib/marketData'
import type { PairId, Timeframe } from '../lib/pairs'
import type { ShockDetector, ShockHit } from '../lib/shockDetect'
import {
  investigateShockCause,
  type ShockCauseReport,
} from '../lib/shockCause'
import type { CalendarEvent, Headline } from '../lib/newsFeed'
import { announceShock } from '../lib/voice'

export function useLiveQuotes(opts: {
  pairId: PairId
  timeframe: Timeframe
  pairLabel: string
  shockAlert: boolean
  shockRef: React.MutableRefObject<ShockDetector | null>
  eventsRef: React.MutableRefObject<CalendarEvent[]>
  headlinesRef: React.MutableRefObject<Headline[]>
  setLivePrice: (px: number) => void
  setLiveBid: (b: number) => void
  setLiveAsk: (a: number) => void
  setLiveSource: (fn: (prev: string | null) => string | null) => void
  setLiveError: (e: string | null) => void
  setCandles: React.Dispatch<React.SetStateAction<Candle[]>>
  onShock: (report: {
    dir: 'UP' | 'DOWN'
    pips: number
    label: string
    cause: ShockCauseReport
    until: number
  }) => void
  onShockClear: () => void
  /** Fired on every successful quote (freshness clock). */
  onQuote?: () => void
}) {
  const {
    pairId,
    timeframe,
    pairLabel,
    shockAlert,
    shockRef,
    eventsRef,
    headlinesRef,
    setLivePrice,
    setLiveBid,
    setLiveAsk,
    setLiveSource,
    setLiveError,
    setCandles,
    onShock,
    onShockClear,
    onQuote,
  } = opts

  const pendingTickRef = useRef<number | null>(null)
  const tickFlushTimer = useRef<number | null>(null)
  const shockClearTimer = useRef<number | null>(null)
  const onShockRef = useRef(onShock)
  const onShockClearRef = useRef(onShockClear)
  const onQuoteRef = useRef(onQuote)
  onShockRef.current = onShock
  onShockClearRef.current = onShockClear
  onQuoteRef.current = onQuote

  useEffect(() => {
    let cancelled = false
    let inFlight = false
    let streaming = false
    let lastStreamAt = 0

    function flushTickToChart() {
      tickFlushTimer.current = null
      const px = pendingTickRef.current
      if (px == null || !Number.isFinite(px)) return
      setCandles((prev) => {
        if (prev.length < 30) return prev
        return applyLiveTick(prev, px, timeframe)
      })
    }

    function applyQuote(q: LiveQuote) {
      if (cancelled) return
      const px = q.price
      setLivePrice(px)
      onQuoteRef.current?.()
      if (q.bid != null && Number.isFinite(q.bid)) setLiveBid(q.bid)
      if (q.ask != null && Number.isFinite(q.ask)) setLiveAsk(q.ask)
      pendingTickRef.current = px
      // Keep 1m timeline advancing while backgrounded (slower flush).
      const delay = document.visibilityState === 'hidden' ? 2_000 : 500
      if (tickFlushTimer.current == null) {
        tickFlushTimer.current = window.setTimeout(flushTickToChart, delay)
      }
      if (document.visibilityState === 'hidden') {
        setLiveError(null)
        return
      }
      const tag =
        q.source === 'biquote' && streaming ? 'biquote WS' : q.source
      setLiveSource((prev) => (prev === tag ? prev : tag))
      setLiveError(null)

      if (shockAlert && shockRef.current) {
        const hit: ShockHit | null = shockRef.current.push(px)
        if (hit) {
          const cause = investigateShockCause({
            hit,
            events: eventsRef.current,
            headlines: headlinesRef.current,
          })
          announceShock({
            direction: hit.direction,
            pips: hit.pips,
            windowSec: hit.windowSec,
            label: hit.label,
            pairLabel,
            causeSummary: cause.summary,
          })
          const until = Date.now() + 5 * 60_000
          onShockRef.current({
            dir: hit.direction,
            pips: hit.pips,
            label: hit.label,
            cause,
            until,
          })
          if (shockClearTimer.current)
            window.clearTimeout(shockClearTimer.current)
          shockClearTimer.current = window.setTimeout(() => {
            onShockClearRef.current()
            shockClearTimer.current = null
          }, 5 * 60_000)
        }
      }
    }

    const stopStream =
      BIQUOTE_SYMBOLS[pairId] != null
        ? subscribeBiquoteTicks(pairId, (q) => {
            streaming = true
            lastStreamAt = Date.now()
            applyQuote(q)
          })
        : () => {}

    async function poll() {
      if (inFlight) return
      if (streaming && Date.now() - lastStreamAt < 4000) return
      inFlight = true
      try {
        const q = await fetchLiveQuote(pairId)
        if (cancelled || !q) return
        if (
          streaming &&
          Date.now() - lastStreamAt < 1500 &&
          q.source !== 'biquote'
        ) {
          return
        }
        applyQuote(q)
      } catch {
        /* keep chart */
      } finally {
        inFlight = false
      }
    }

    void poll()
    const id = window.setInterval(() => void poll(), 1000)
    const watch = window.setInterval(() => {
      if (streaming && Date.now() - lastStreamAt > 8000) streaming = false
    }, 2000)

    const onVis = () => {
      if (document.visibilityState !== 'visible' || cancelled) return
      if (tickFlushTimer.current != null) {
        window.clearTimeout(tickFlushTimer.current)
        tickFlushTimer.current = null
      }
      // Immediate tip + gap fill on return (pairs with App candle refetch).
      flushTickToChart()
    }
    document.addEventListener('visibilitychange', onVis)

    return () => {
      cancelled = true
      stopStream()
      window.clearInterval(id)
      window.clearInterval(watch)
      document.removeEventListener('visibilitychange', onVis)
      if (tickFlushTimer.current != null) {
        window.clearTimeout(tickFlushTimer.current)
        tickFlushTimer.current = null
      }
      if (shockClearTimer.current != null) {
        window.clearTimeout(shockClearTimer.current)
        shockClearTimer.current = null
      }
    }
  }, [
    pairId,
    timeframe,
    pairLabel,
    shockAlert,
    shockRef,
    eventsRef,
    headlinesRef,
    setLivePrice,
    setLiveBid,
    setLiveAsk,
    setLiveSource,
    setLiveError,
    setCandles,
  ])
}
