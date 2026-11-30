/**
 * Watch all desk-core pairs for shock moves and hunt reasons.
 */

import { useEffect, useRef } from 'react'
import {
  ANOMALY_HUNT_MS,
  investigateAnomalyCause,
  type DeskAnomaly,
} from '../lib/anomalyCause'
import { fetchBiquoteQuote } from '../lib/biquote'
import { DESK_CORE_IDS } from '../lib/deskCore'
import type { CalendarEvent, Headline } from '../lib/newsFeed'
import { getPair, type PairId } from '../lib/pairs'
import { ShockDetector } from '../lib/shockDetect'

const POLL_MS = 1_500
const DEDUPE_MS = 90_000

export function useDeskAnomalyWatch(opts: {
  enabled: boolean
  events: CalendarEvent[]
  headlines: Headline[]
  onAnomaly: (a: DeskAnomaly) => void
}): void {
  const eventsRef = useRef(opts.events)
  const headlinesRef = useRef(opts.headlines)
  const onAnomalyRef = useRef(opts.onAnomaly)
  eventsRef.current = opts.events
  headlinesRef.current = opts.headlines
  onAnomalyRef.current = opts.onAnomaly

  const detectorsRef = useRef<Map<PairId, ShockDetector>>(new Map())
  const lastHitRef = useRef<Map<string, number>>(new Map())

  useEffect(() => {
    if (!opts.enabled) return
    let cancelled = false
    let inFlight = false

    for (const id of DESK_CORE_IDS) {
      if (!detectorsRef.current.has(id)) {
        const pair = getPair(id)
        detectorsRef.current.set(
          id,
          new ShockDetector({
            pip: pair.pip,
            rules: [
              {
                windowSec: 60,
                thresholdPips: 20,
                label: '1分',
                cooldownSec: 90,
              },
              {
                windowSec: 600,
                thresholdPips: 50,
                label: '10分',
                cooldownSec: 180,
              },
            ],
          }),
        )
      }
    }

    async function tick() {
      if (cancelled || inFlight) return
      inFlight = true
      try {
        await Promise.all(
          DESK_CORE_IDS.map(async (id) => {
            try {
              const q = await fetchBiquoteQuote(id, { allowStale: false })
              if (!q || cancelled) return
              const det = detectorsRef.current.get(id)
              if (!det) return
              const hit = det.push(q.price)
              if (!hit) return

              const dedupeKey = `${id}:${hit.windowSec}:${hit.direction}`
              const now = Date.now()
              if (now - (lastHitRef.current.get(dedupeKey) ?? 0) < DEDUPE_MS) {
                return
              }
              lastHitRef.current.set(dedupeKey, now)

              const pair = getPair(id)
              const cause = investigateAnomalyCause({
                hit,
                events: eventsRef.current,
                headlines: headlinesRef.current,
              })

              onAnomalyRef.current({
                id: `${id}-${now}`,
                pairId: id,
                pairLabel: pair.label,
                kind: 'desk',
                dir: hit.direction,
                pips: hit.pips,
                label: hit.label,
                cause,
                atMs: now,
                huntUntilMs: now + ANOMALY_HUNT_MS,
              })
            } catch {
              /* keep watching */
            }
          }),
        )
      } finally {
        inFlight = false
      }
    }

    void tick()
    const id = window.setInterval(() => void tick(), POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [opts.enabled])
}
