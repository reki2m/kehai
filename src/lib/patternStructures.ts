/**
 * Classic reversal / failed-pattern structures for breakthrough hunt:
 * double top/bottom, H&S / inv H&S, and negation (failed H&S → continuation).
 * Swing-based; not a TV script port.
 */

import type { Candle } from './marketData'

export type PatternKind =
  | 'double_top'
  | 'double_bottom'
  | 'hs'
  | 'ihs'
  | 'hs_negate'
  | 'ihs_negate'

export interface PatternHit {
  time: number
  kind: PatternKind
  side: 'BUY' | 'SELL'
  /** Neckline / break level. */
  level: number
}

interface Swing {
  i: number
  time: number
  price: number
  kind: 'H' | 'L'
}

function swings(candles: Candle[], left = 3, right = 3): Swing[] {
  const out: Swing[] = []
  for (let i = left; i < candles.length - right; i++) {
    const c = candles[i]!
    let isH = true
    let isL = true
    for (let k = 1; k <= left; k++) {
      if (candles[i - k]!.high >= c.high) isH = false
      if (candles[i - k]!.low <= c.low) isL = false
    }
    for (let k = 1; k <= right; k++) {
      if (candles[i + k]!.high > c.high) isH = false
      if (candles[i + k]!.low < c.low) isL = false
    }
    // Confirm only after `right` bars exist (causal at i+right).
    if (isH) out.push({ i, time: c.time, price: c.high, kind: 'H' })
    if (isL) out.push({ i, time: c.time, price: c.low, kind: 'L' })
  }
  return out
}

/**
 * Scan for pattern breakouts / negations. Emits at the bar of confirmation.
 */
export function detectPatternHits(
  candles: Candle[],
  opts?: { swing?: number; tolPct?: number },
): PatternHit[] {
  const swing = opts?.swing ?? 3
  const tolPct = opts?.tolPct ?? 0.0012 // ~12 pips on 160 JPY
  if (candles.length < swing * 2 + 30) return []

  const sw = swings(candles, swing, swing)
  // Map confirm index (i+swing) → swing
  const byConfirm = new Map<number, Swing[]>()
  for (const s of sw) {
    const conf = s.i + swing
    const list = byConfirm.get(conf) ?? []
    list.push(s)
    byConfirm.set(conf, list)
  }

  const confirmed: Swing[] = []
  const hits: PatternHit[] = []
  const emitted = new Set<string>()

  function near(a: number, b: number): boolean {
    const mid = (a + b) / 2
    return mid > 0 && Math.abs(a - b) / mid <= tolPct
  }

  for (let i = 0; i < candles.length; i++) {
    const just = byConfirm.get(i)
    if (just) confirmed.push(...just)
    if (confirmed.length < 3) continue

    const highs = confirmed.filter((s) => s.kind === 'H')
    const lows = confirmed.filter((s) => s.kind === 'L')
    const c = candles[i]!

    // Double top → sell on close below neckline (last low between the two highs)
    if (highs.length >= 2 && lows.length >= 1) {
      const h2 = highs[highs.length - 1]!
      const h1 = highs[highs.length - 2]!
      if (h2.i > h1.i && near(h1.price, h2.price)) {
        const neck = lows.filter((l) => l.i > h1.i && l.i < h2.i).pop()
        if (neck && c.close < neck.price) {
          const key = `dt:${h1.i}:${h2.i}`
          if (!emitted.has(key)) {
            emitted.add(key)
            hits.push({
              time: c.time,
              kind: 'double_top',
              side: 'SELL',
              level: neck.price,
            })
          }
        }
      }
    }

    // Double bottom → buy on close above neckline
    if (lows.length >= 2 && highs.length >= 1) {
      const l2 = lows[lows.length - 1]!
      const l1 = lows[lows.length - 2]!
      if (l2.i > l1.i && near(l1.price, l2.price)) {
        const neck = highs.filter((h) => h.i > l1.i && h.i < l2.i).pop()
        if (neck && c.close > neck.price) {
          const key = `db:${l1.i}:${l2.i}`
          if (!emitted.has(key)) {
            emitted.add(key)
            hits.push({
              time: c.time,
              kind: 'double_bottom',
              side: 'BUY',
              level: neck.price,
            })
          }
        }
      }
    }

    // H&S: H-L-H-L-H with middle H highest; sell break of neck (avg of two lows)
    if (highs.length >= 3 && lows.length >= 2) {
      const h3 = highs[highs.length - 1]!
      const h2 = highs[highs.length - 2]!
      const h1 = highs[highs.length - 3]!
      if (h2.price > h1.price && h2.price > h3.price && near(h1.price, h3.price)) {
        const lA = lows.filter((l) => l.i > h1.i && l.i < h2.i).pop()
        const lB = lows.filter((l) => l.i > h2.i && l.i < h3.i).pop()
        if (lA && lB) {
          const neck = (lA.price + lB.price) / 2
          const key = `hs:${h1.i}:${h2.i}:${h3.i}`
          if (c.close < neck && !emitted.has(key)) {
            emitted.add(key)
            hits.push({
              time: c.time,
              kind: 'hs',
              side: 'SELL',
              level: neck,
            })
          }
          // 三尊否定: after right shoulder, reclaim above head mid / right shoulder
          if (
            c.close > h3.price &&
            c.time > candles[h3.i + swing]!.time &&
            !emitted.has(`hsn:${key}`)
          ) {
            emitted.add(`hsn:${key}`)
            hits.push({
              time: c.time,
              kind: 'hs_negate',
              side: 'BUY',
              level: h3.price,
            })
          }
        }
      }
    }

    // Inverse H&S
    if (lows.length >= 3 && highs.length >= 2) {
      const l3 = lows[lows.length - 1]!
      const l2 = lows[lows.length - 2]!
      const l1 = lows[lows.length - 3]!
      if (l2.price < l1.price && l2.price < l3.price && near(l1.price, l3.price)) {
        const hA = highs.filter((h) => h.i > l1.i && h.i < l2.i).pop()
        const hB = highs.filter((h) => h.i > l2.i && h.i < l3.i).pop()
        if (hA && hB) {
          const neck = (hA.price + hB.price) / 2
          const key = `ihs:${l1.i}:${l2.i}:${l3.i}`
          if (c.close > neck && !emitted.has(key)) {
            emitted.add(key)
            hits.push({
              time: c.time,
              kind: 'ihs',
              side: 'BUY',
              level: neck,
            })
          }
          if (
            c.close < l3.price &&
            c.time > candles[l3.i + swing]!.time &&
            !emitted.has(`ihsn:${key}`)
          ) {
            emitted.add(`ihsn:${key}`)
            hits.push({
              time: c.time,
              kind: 'ihs_negate',
              side: 'SELL',
              level: l3.price,
            })
          }
        }
      }
    }
  }

  return hits
}
