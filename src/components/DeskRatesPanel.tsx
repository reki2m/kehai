/**
 * Live mids for the five desk-core FX pairs — replaces the fill/rules column.
 */
import { useEffect, useState } from 'react'
import { subscribeBiquoteTicksMany } from '../lib/biquote'
import { DESK_CORE_IDS } from '../lib/deskCore'
import { fetchLiveQuote } from '../lib/liveRates'
import { getPair, type PairId } from '../lib/pairs'

type Dir = 'up' | 'down' | null

interface RateRow {
  mid: number | null
  bid: number | null
  ask: number | null
  at: number | null
  dir: Dir
  /** Bumps on each directional tick so CSS can re-flash. */
  flash: number
}

type RateMap = Record<PairId, RateRow>

function emptyMap(): RateMap {
  const m = {} as RateMap
  for (const id of DESK_CORE_IDS) {
    m[id] = { mid: null, bid: null, ask: null, at: null, dir: null, flash: 0 }
  }
  return m
}

function midOf(bid: number | null, ask: number | null, fallback: number | null) {
  if (
    bid != null &&
    ask != null &&
    Number.isFinite(bid) &&
    Number.isFinite(ask) &&
    ask >= bid
  ) {
    return (bid + ask) / 2
  }
  return fallback != null && Number.isFinite(fallback) ? fallback : null
}

interface Props {
  activeId: PairId
  onSelect: (id: PairId) => void
}

export function DeskRatesPanel({ activeId, onSelect }: Props) {
  const [rates, setRates] = useState<RateMap>(() => emptyMap())

  useEffect(() => {
    let cancelled = false

    function apply(
      id: PairId,
      mid: number | null,
      bid?: number | null,
      ask?: number | null,
      at?: number | null,
    ) {
      if (cancelled) return
      const pair = getPair(id)
      const eps = pair.pip * 0.05
      setRates((prev) => {
        const cur = prev[id] ?? {
          mid: null,
          bid: null,
          ask: null,
          at: null,
          dir: null as Dir,
          flash: 0,
        }
        const nextBid = bid != null && Number.isFinite(bid) ? bid : cur.bid
        const nextAsk = ask != null && Number.isFinite(ask) ? ask : cur.ask
        const nextMid = midOf(nextBid, nextAsk, mid ?? cur.mid)
        if (
          nextMid === cur.mid &&
          nextBid === cur.bid &&
          nextAsk === cur.ask
        ) {
          return prev
        }
        let dir = cur.dir
        let flash = cur.flash
        if (
          nextMid != null &&
          cur.mid != null &&
          Number.isFinite(nextMid) &&
          Number.isFinite(cur.mid)
        ) {
          const d = nextMid - cur.mid
          if (d > eps) {
            dir = 'up'
            flash = cur.flash + 1
          } else if (d < -eps) {
            dir = 'down'
            flash = cur.flash + 1
          }
        }
        return {
          ...prev,
          [id]: {
            mid: nextMid,
            bid: nextBid,
            ask: nextAsk,
            at: at ?? Math.floor(Date.now() / 1000),
            dir,
            flash,
          },
        }
      })
    }

    async function poll() {
      await Promise.all(
        DESK_CORE_IDS.map(async (id) => {
          try {
            // biquote → Twelve → Yahoo/CI Swissquote — never leave the strip blank
            // on a single-feed outage.
            const q = await fetchLiveQuote(id)
            if (!q) return
            apply(id, q.price, q.bid ?? null, q.ask ?? null, q.at)
          } catch {
            /* keep last */
          }
        }),
      )
    }

    void poll()
    const pollId = window.setInterval(() => void poll(), 2_500)
    const stop = subscribeBiquoteTicksMany([...DESK_CORE_IDS], (id, q) => {
      apply(id, q.price, q.bid ?? null, q.ask ?? null, q.at)
    })

    return () => {
      cancelled = true
      window.clearInterval(pollId)
      stop()
    }
  }, [])

  return (
    <section className="desk-rates" aria-label="主要5銘柄レート">
      <div className="desk-rates-head">
        <h2>レート</h2>
        <p className="desk-rates-lead">青↑ 赤↓</p>
      </div>
      <ul className="desk-rates-list">
        {DESK_CORE_IDS.map((id) => {
          const pair = getPair(id)
          const row = rates[id]
          const mid = row?.mid
          const active = activeId === id
          const dir = row?.dir
          return (
            <li key={id}>
              <button
                type="button"
                className={`desk-rate-row${active ? ' is-active' : ''}${dir ? ` is-${dir}` : ''}`}
                onClick={() => onSelect(id)}
                title={`${pair.label} をチャート表示`}
              >
                <span className="desk-rate-name">{pair.label}</span>
                <span
                  key={`${id}-${row?.flash ?? 0}`}
                  className={`desk-rate-mid${dir ? ` ${dir}` : ''}`}
                >
                  {mid != null && Number.isFinite(mid)
                    ? mid.toFixed(pair.digits)
                    : '—'}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
