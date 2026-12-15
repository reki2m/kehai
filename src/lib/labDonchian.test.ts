import { describe, expect, it } from 'vitest'
import {
  atrPipsSeries,
  donchianStatus,
  isPrincipalHours,
  LAB_DONCHIAN_SPEC,
  labStandby,
  runDonchian,
  type DonchianSpec,
} from './labDonchian'
import type { Candle } from './marketData'

// 2026-09-02 (Wed) 02:00 UTC — inside principal hours, not an excluded hour.
const T0 = Date.UTC(2026, 8, 2, 2, 0, 0) / 1000
const PIP = 0.01
/** First index where the N=70 channel is defined. */
const SIG = 80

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
    const c = flat(120)
    // breakout bar closes above the 70-bar high (150.015)
    c[SIG] = bar(SIG, 150.0, 150.05, 150.0, 150.04)
    // next bar opens at the entry, then price falls to TP (40 pips below) later
    c[SIG + 1] = bar(SIG + 1, 150.04, 150.045, 150.03, 150.035)
    c[SIG + 2] = bar(SIG + 2, 150.035, 150.04, 149.6, 149.65)
    const run = runDonchian(c, spec)
    const t = run.trades.find((x) => x.signalTime === c[SIG]!.time)
    expect(t).toBeDefined()
    expect(t!.side).toBe('SELL')
    expect(t!.entry).toBe(150.04)
    expect(t!.reason).toBe('TP')
    expect(t!.grossPips).toBeCloseTo(40, 6)
    expect(t!.netPips).toBeCloseTo(40 - spec.spreadPips, 6)
  })

  it('stop wins when SL and TP are inside the same bar', () => {
    const c = flat(120)
    c[SIG] = bar(SIG, 150.0, 150.05, 150.0, 150.04)
    c[SIG + 1] = bar(SIG + 1, 150.04, 151.5, 148.0, 150.0)
    const t = runDonchian(c, spec).trades.find((x) => x.signalTime === c[SIG]!.time)
    expect(t!.reason).toBe('SL')
    expect(t!.grossPips).toBeCloseTo(-12, 6)
  })

  it('skips signals below the ATR floor and in excluded UTC hours', () => {
    const quiet: Candle[] = []
    for (let i = 0; i < 120; i++) quiet.push(bar(i, 150, 150.004, 149.996, 150))
    quiet[SIG] = bar(SIG, 150, 150.05, 150, 150.04)
    expect(runDonchian(quiet, spec).signals).toHaveLength(0)

    // same flat series but shifted so signal bar lands in UTC 12h
    const shift = Date.UTC(2026, 8, 2, 12, 0, 0) / 1000 - (T0 + SIG * 60)
    const c = flat(120).map((b) => ({ ...b, time: b.time + shift }))
    c[SIG] = { ...bar(SIG, 150, 150.05, 150, 150.04), time: c[SIG]!.time }
    expect(runDonchian(c, spec).signals.filter((s) => s.index === SIG)).toHaveLength(0)
  })

  it('cooldown suppresses back-to-back signals', () => {
    const c = flat(130)
    c[SIG] = bar(SIG, 150, 150.05, 150, 150.04)
    c[SIG + 2] = bar(SIG + 2, 150, 150.06, 150, 150.05)
    const idx = runDonchian(c, spec).signals.map((s) => s.index)
    expect(idx).toContain(SIG)
    expect(idx).not.toContain(SIG + 2)
  })

  it('reports an open trade (no exit yet) and a pending signal on the last bar', () => {
    const c = flat(120)
    c[SIG] = bar(SIG, 150.0, 150.05, 150.0, 150.04)
    const run = runDonchian(c.slice(0, SIG + 5), spec)
    expect(run.open).not.toBeNull()
    expect(run.open!.side).toBe('SELL')
    expect(run.trades.some((t) => t.signalTime === c[SIG]!.time)).toBe(false)

    const pend = runDonchian(c.slice(0, SIG + 1), spec)
    expect(pend.pending).not.toBeNull()
    expect(pend.pending!.side).toBe('SELL')
    expect(pend.pending!.stop).toBeGreaterThan(pend.pending!.refPrice)
  })

  it('day loss cap stops new trades after the net loss limit', () => {
    // Need ≥N flat bars between stop-outs so the channel resets to 150.
    const c = flat(520)
    for (const i of [SIG, 200, 320, 440]) {
      c[i] = bar(i, 150.0, 150.05, 150.0, 150.04)
      c[i + 1] = bar(i + 1, 150.04, 152.0, 150.04, 151.9)
      for (let k = i + 2; k < i + 10 && k < 520; k++) {
        c[k] = bar(k, 151.9, 151.92, 151.88, 151.9)
      }
      for (let k = i + 10; k < i + 10 + spec.n && k < 520; k++) {
        c[k] = bar(k, 150.0, 150.015, 149.985, 150.0)
      }
    }
    const uncapped = runDonchian(c, spec).trades.length
    const capped = runDonchian(c, { ...spec, dayLossCap: 20 }).trades.length
    expect(uncapped).toBeGreaterThanOrEqual(2)
    expect(capped).toBeLessThan(uncapped)
  })

  it('break-even lock turns a reversal into a small win instead of a full stop', () => {
    const c = flat(160)
    c[SIG] = bar(SIG, 150.0, 150.05, 150.0, 150.04) // SELL fade, entry 150.04 next bar
    c[SIG + 1] = bar(SIG + 1, 150.04, 150.045, 149.9, 149.95) // best low 149.90 = +14p in favour -> arms
    c[SIG + 2] = bar(SIG + 2, 149.95, 150.1, 149.94, 150.05) // rebounds above the lock, below the full stop
    const noBe = runDonchian(c, { ...spec, beTrig: 0 }).trades.find((x) => x.signalTime === c[SIG]!.time)!
    const be = runDonchian(c, spec).trades.find((x) => x.signalTime === c[SIG]!.time)!
    expect(noBe.reason).not.toBe('SL')
    expect(be.reason).toBe('SL')
    expect(be.grossPips).toBeCloseTo(1, 6) // locked entry-1p (SELL: 150.03)
  })

  it('status exposes distance to the channel edges', () => {
    const s = donchianStatus(flat(100), spec)
    expect(s.atrOk).toBe(true)
    expect(s.sessionOk).toBe(true)
    expect(s.toSellPips).toBeCloseTo(1.5, 6)
    expect(s.toBuyPips).toBeCloseTo(1.5, 6)
  })

  it('standby arms when price is within the approach band and gates are green', () => {
    const c = flat(100)
    // Nudge close toward the high so sell-distance shrinks inside standbyPips.
    c[99] = bar(99, 150.0, 150.015, 149.985, 150.01)
    const run = runDonchian(c, spec)
    expect(run.pending).toBeNull()
    expect(run.open).toBeNull()
    const sb = labStandby(run, spec)
    expect(sb).not.toBeNull()
    expect(sb!.side).toBe('SELL')
    expect(sb!.remainPips).toBeLessThanOrEqual(spec.standbyPips)
    expect(labStandby(run, { ...spec, standbyPips: 0.1 })).toBeNull()
  })

  it('principal hours: weekday UTC 00-18 only', () => {
    expect(isPrincipalHours(Date.UTC(2026, 8, 2, 17, 59) / 1000)).toBe(true)
    expect(isPrincipalHours(Date.UTC(2026, 8, 2, 18, 0) / 1000)).toBe(false)
    expect(isPrincipalHours(Date.UTC(2026, 8, 5, 10, 0) / 1000)).toBe(false) // Saturday
  })
})
