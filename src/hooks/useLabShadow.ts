import { useEffect, useRef, useState } from 'react'
import {
  runDonchian,
  type DonchianRun,
  type DonchianTrade,
} from '../lib/labDonchian'
import { getLabActiveSpec } from '../lib/labActiveSpec'
import { histCandlesUrl } from '../lib/http'
import {
  fetchLabShadowM1,
  fetchLiveCandles,
  mergeArchiveCandles,
} from '../lib/liveRates'
import type { Candle } from '../lib/marketData'
import {
  loadLabLedger,
  replaceTradesFrom,
  saveLabLedger,
  upsertTrades,
  type LedgerTrade,
} from '../lib/shadowLedger'

const SNAP_MS = 60_000
const LIVE_MS = 5_000
/** Ignore trades right after the window start: the cooldown/busy chain is not warmed up. */
const WARMUP_BARS = 120

function completed(candles: Candle[], nowSec: number): Candle[] {
  return candles.filter((c) => c.time + 60 <= nowSec)
}

function toLedger(t: DonchianTrade): LedgerTrade {
  return {
    id: `lab-donchian:${t.entryTime}`,
    source: 'lab-donchian',
    pairId: 'USDJPY',
    side: t.side,
    entryTime: t.entryTime,
    exitTime: t.exitTime,
    netPips: t.netPips,
    reason: t.reason,
    signalTime: t.signalTime,
    entry: t.entry,
    exit: t.exit,
  }
}

export interface LabShadowState {
  /** Persisted closed shadow trades (JST day/month rollups are computed from these). */
  trades: LedgerTrade[]
  /** Fresh run on the live feed — open / pending / channel status. */
  live: DonchianRun | null
  /** Source age of the M1 history used for the ledger (sec). */
  snapshotAgeSec: number | null
  /** Seconds between the last completed bar's close and now — the signal-latency floor. */
  liveLagSec: number | null
  liveSource: string | null
  updatedAt: number | null
  error: string | null
}

/**
 * Shadow-tracks the lab Donchian fade on USDJPY regardless of any manual entry.
 * Closed trades come from the ~30d CI month snapshot + November archive;
 * the live signal state comes from the fastest feed.
 */
export function useLabShadow(): LabShadowState {
  const [trades, setTrades] = useState<LedgerTrade[]>(() => loadLabLedger())
  const [live, setLive] = useState<DonchianRun | null>(null)
  const [snapAge, setSnapAge] = useState<number | null>(null)
  const [liveLag, setLiveLag] = useState<number | null>(null)
  const [liveSource, setLiveSource] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const snapBusy = useRef(false)
  const liveBusy = useRef(false)

  useEffect(() => {
    let cancelled = false

    async function pullSnapshot() {
      if (snapBusy.current) return
      snapBusy.current = true
      try {
        const nowSec = Math.floor(Date.now() / 1000)
        const liveSnap = completed(await fetchLabShadowM1(), nowSec)
        let hist: Candle[] = []
        try {
          const histRes = await fetch(histCandlesUrl('USDJPY', '1m'))
          if (histRes.ok) {
            const body = (await histRes.json()) as { candles?: Candle[] }
            hist = Array.isArray(body.candles) ? body.candles : []
          }
        } catch {
          hist = []
        }
        const snap = completed(mergeArchiveCandles(hist, liveSnap, 60), nowSec)
        if (cancelled) return
        const spec = getLabActiveSpec()
        if (snap.length > WARMUP_BARS + spec.n) {
          const run = runDonchian(snap, spec)
          const from = snap[WARMUP_BARS]!.time
          const incoming = run.trades
            .filter((t) => t.entryTime >= from)
            .map(toLedger)
          setTrades((prev) => {
            const spanSec =
              snap[snap.length - 1]!.time - snap[0]!.time
            // Long history (archive + ~30d) rebuilds 本月/通算; short fallback
            // still upserts so a 6h snapshot cannot wipe older days.
            const next =
              spanSec >= 5 * 86400
                ? replaceTradesFrom(prev, incoming, from)
                : upsertTrades(prev, incoming)
            saveLabLedger(next)
            return next
          })
          setSnapAge(Math.max(0, nowSec - snap[snap.length - 1]!.time))
        }
        setError(null)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : '取得失敗')
      } finally {
        snapBusy.current = false
      }
    }

    async function pullLive() {
      if (liveBusy.current) return
      liveBusy.current = true
      try {
        const nowSec = Math.floor(Date.now() / 1000)
        const lv = await fetchLiveCandles('USDJPY', '1m')
        if (cancelled) return
        const done = completed(lv.candles, nowSec)
        const spec = getLabActiveSpec()
        if (done.length > spec.n + 20) {
          setLive(runDonchian(done, spec))
          setLiveLag(Math.max(0, nowSec - (done[done.length - 1]!.time + 60)))
        }
        setLiveSource(lv.source)
        setUpdatedAt(Date.now())
      } catch {
        /* keep previous live state */
      } finally {
        liveBusy.current = false
      }
    }

    void pullSnapshot()
    void pullLive()
    const a = window.setInterval(() => void pullSnapshot(), SNAP_MS)
    const b = window.setInterval(() => void pullLive(), LIVE_MS)
    return () => {
      cancelled = true
      window.clearInterval(a)
      window.clearInterval(b)
    }
  }, [])

  return {
    trades,
    live,
    snapshotAgeSec: snapAge,
    liveLagSec: liveLag,
    liveSource,
    updatedAt,
    error,
  }
}
