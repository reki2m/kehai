import { describe, expect, it } from 'vitest'
import {
  atrPipsSeries,
  donchianStatus,
  isPrincipalHours,
  LAB_DONCHIAN_SPEC,
  runDonchian,
  type DonchianSpec,
} from './labDonchian'
import type { Candle } from './marketData'

// 2026-09-02 (Wed) 02:00 UTC — inside principal hours, not an excluded hour.
const T0 = Date.UTC(2026, 8, 2, 2, 0, 0) / 1000
const PIP = 0.01

function bar(i: number, o: number, h: number, l: number, c: number): Candle {
  return { time: T0 + i * 60, open: o, high: h, low: l, close: c, volume: 0 }
}

/** Flat 150.00 channel, each bar ranges 3 pips (ATR 3). */
function flat(n: number): Candle[] {
  const out: Candle[] = []
  for (let i = 0; i < n; i++) out.push(bar(i, 150.0, 150.015, 149.985, 150.0))
  return out
}

const spec: DonchianSpec = { ...LAB_DONCHIAN_SPEC, dayLossCap: null }

describe('labDonchian', () => {
  it('ATR is the simple mean of true range in pips', () => {
    const atr = atrPipsSeries(flat(30), PIP)
    expect(atr[12]).toBeNaN()
    expect(atr[13]).toBeCloseTo(3, 6)
    expect(atr[29]).toBeCloseTo(3, 6)
  })

  it('fades a close above the prior channel high (SELL) and takes profit', () => {
    const c = flat(60)
    // breakout bar closes above the 40-bar high (150.015)
    c[50] = bar(50, 150.0, 150.05, 150.0, 150.04)
    // next bar opens at the entry, then price falls to TP (60 pips below) later
    c[51] = bar(51, 150.04, 150.045, 150.03, 150.035)
    c[52] = bar(52, 150.035, 150.04, 149.4, 149.45)
    const run = runDonchian(c, spec)
    const t = run.trades.find((x) => x.signalTime === c[50]!.time)
    expect(t).toBeDefined()
    expect(t!.side).toBe('SELL')
    expect(t!.entry).toBe(150.04)
    expect(t!.reason).toBe('TP')
    expect(t!.grossPips).toBeCloseTo(60, 6)
    expect(t!.netPips).toBeCloseTo(60 - spec.spreadPips, 6)
  })

  it('stop wins when SL and TP are inside the same bar', () => {
    const c = flat(60)
    c[50] = bar(50, 150.0, 150.05, 150.0, 150.04)
    c[51] = bar(51, 150.04, 151.5, 148.0, 150.0)
    const t = runDonchian(c, spec).trades.find((x) => x.signalTime === c[50]!.time)
    expect(t!.reason).toBe('SL')
    expect(t!.grossPips).toBeCloseTo(-16, 6)
  })

  it('skips signals below the ATR floor and in excluded UTC hours', () => {
    const quiet: Candle[] = []
    for (let i = 0; i < 60; i++) quiet.push(bar(i, 150, 150.004, 149.996, 150))
    quiet[50] = bar(50, 150, 150.05, 150, 150.04)
    expect(runDonchian(quiet, spec).signals).toHaveLength(0)

    // same flat series but shifted so bar 50 lands in UTC 12h
    const shift = Date.UTC(2026, 8, 2, 12, 0, 0) / 1000 - (T0 + 50 * 60)
    const c = flat(60).map((b) => ({ ...b, time: b.time + shift }))
    c[50] = { ...bar(50, 150, 150.05, 150, 150.04), time: c[50]!.time }
    expect(runDonchian(c, spec).signals.filter((s) => s.index === 50)).toHaveLength(0)
  })

  it('cooldown suppresses back-to-back signals', () => {
    const c = flat(70)
    c[50] = bar(50, 150, 150.05, 150, 150.04)
    c[52] = bar(52, 150, 150.06, 150, 150.05)
    const idx = runDonchian(c, spec).signals.map((s) => s.index)
    expect(idx).toContain(50)
    expect(idx).not.toContain(52)
  })

  it('reports an open trade (no exit yet) and a pending signal on the last bar', () => {
    const c = flat(60)
    c[50] = bar(50, 150.0, 150.05, 150.0, 150.04)
    const run = runDonchian(c.slice(0, 55), spec)
    expect(run.open).not.toBeNull()
    expect(run.open!.side).toBe('SELL')
    expect(run.trades.some((t) => t.signalTime === c[50]!.time)).toBe(false)

    const pend = runDonchian(c.slice(0, 51), spec)
    expect(pend.pending).not.toBeNull()
    expect(pend.pending!.side).toBe('SELL')
    expect(pend.pending!.stop).toBeGreaterThan(pend.pending!.refPrice)
  })

  it('day loss cap stops new trades after the net loss limit', () => {
    const c = flat(400)
    // repeated SELL breakouts that stop out (price keeps rising)
    for (const i of [50, 120, 190, 260]) {
      c[i] = bar(i, 150.0, 150.05, 150.0, 150.04)
      c[i + 1] = bar(i + 1, 150.04, 152.0, 150.04, 151.9)
      for (let k = i + 2; k < i + 30; k++) c[k] = bar(k, 151.9, 151.92, 151.88, 151.9)
      for (let k = i + 30; k < i + 69 && k < 400; k++) c[k] = bar(k, 150.0, 150.015, 149.985, 150.0)
    }
    const uncapped = runDonchian(c, spec).trades.length
    const capped = runDonchian(c, { ...spec, dayLossCap: 20 }).trades.length
    expect(uncapped).toBeGreaterThanOrEqual(2)
    expect(capped).toBeLessThan(uncapped)
  })

  it('break-even lock turns a reversal into a small win instead of a full stop', () => {
    const c = flat(120)
    c[50] = bar(50, 150.0, 150.05, 150.0, 150.04) // SELL fade, entry 150.04 next bar
    c[51] = bar(51, 150.04, 150.045, 149.9, 149.95) // best low 149.90 = +14p in favour -> arms
    c[52] = bar(52, 149.95, 150.1, 149.94, 150.05) // rebounds above the lock, below the full stop
    const noBe = runDonchian(c, { ...spec, beTrig: 0 }).trades.find((x) => x.signalTime === c[50]!.time)!
    const be = runDonchian(c, spec).trades.find((x) => x.signalTime === c[50]!.time)!
    expect(noBe.reason).not.toBe('SL')
    expect(be.reason).toBe('SL')
    expect(be.grossPips).toBeCloseTo(1, 6) // locked entry-1p (SELL: 150.03)
  })

  it('status exposes distance to the channel edges', () => {
    const s = donchianStatus(flat(60), spec)
    expect(s.atrOk).toBe(true)
    expect(s.sessionOk).toBe(true)
    expect(s.toSellPips).toBeCloseTo(1.5, 6)
    expect(s.toBuyPips).toBeCloseTo(1.5, 6)
  })

  it('principal hours: weekday UTC 00-18 only', () => {
    expect(isPrincipalHours(Date.UTC(2026, 8, 2, 17, 59) / 1000)).toBe(true)
    expect(isPrincipalHours(Date.UTC(2026, 8, 2, 18, 0) / 1000)).toBe(false)
    expect(isPrincipalHours(Date.UTC(2026, 8, 5, 10, 0) / 1000)).toBe(false) // Saturday
  })
})
