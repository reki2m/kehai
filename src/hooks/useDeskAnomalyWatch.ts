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
import { announceInterventionWatch } from '../lib/voice'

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
        const rules =
          id === 'USDJPY'
            ? [
                {
                  windowSec: 60,
                  thresholdPips: 20,
                  label: '1分',
                  cooldownSec: 90,
                },
                {
                  // 短時間60p超の下落 → 介入警戒
                  windowSec: 300,
                  thresholdPips: 60,
                  label: '5分',
                  cooldownSec: 300,
                  directionOnly: 'DOWN' as const,
                  tag: 'intervention',
                },
                {
                  windowSec: 600,
                  thresholdPips: 60,
                  label: '10分',
                  cooldownSec: 300,
                  directionOnly: 'DOWN' as const,
                  tag: 'intervention',
                },
                {
                  windowSec: 600,
                  thresholdPips: 50,
                  label: '10分',
                  cooldownSec: 180,
                },
              ]
            : [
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
              ]
        detectorsRef.current.set(
          id,
          new ShockDetector({
            pip: pair.pip,
            rules,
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
              const intervention = hit.tag === 'intervention'
              if (intervention) {
                announceInterventionWatch({
                  pips: hit.pips,
                  label: hit.label,
                })
              }
              const cause = intervention
                ? {
                    summary: `介入警戒。ドル円が${hit.label}で約${hit.pips.toFixed(0)}p下落`,
                    details: [
                      '短時間の急落は当局介入・思惑介入の警戒対象',
                      `下落 ${hit.pips.toFixed(0)}p / ${hit.label}`,
                      'ポジションと流動性に注意',
                    ],
                    confidence: 'high' as const,
                    primaryTitle: '介入警戒',
                    calendarDriven: false,
                    showPopup: true,
                    sourceKind: 'unknown' as const,
                  }
                : investigateAnomalyCause({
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
                label: intervention ? '介入警戒' : hit.label,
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
