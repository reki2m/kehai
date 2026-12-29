#!/usr/bin/env node
/**
 * Fetch Yahoo M1 (and key TFs) into public/live/*.json for GitHub Pages.
 * Run in Actions (server-side) — browser CORS cannot hit Yahoo.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'public', 'live')

const SYMBOLS = {
  USDJPY: 'USDJPY=X',
  EURUSD: 'EURUSD=X',
  GBPJPY: 'GBPJPY=X',
  EURJPY: 'EURJPY=X',
  AUDUSD: 'AUDUSD=X',
  USDCHF: 'USDCHF=X',
  GBPUSD: 'GBPUSD=X',
  NZDUSD: 'NZDUSD=X',
  CADJPY: 'CADJPY=X',
  EURGBP: 'EURGBP=X',
  USOIL: 'CL=F',
  NIKKEI: 'NIY=F',
  DOW: 'YM=F',
  /** Cash Nasdaq-100 / SOX — required for Pages (no Yahoo CORS). */
  NASDAQ: '^NDX',
  SOX: '^SOX',
  VIX: '^VIX',
  DXY: 'DX-Y.NYB',
  US10Y: '^TNX',
  XAU: 'GC=F',
  BTC: 'BTC-USD',
}

const TFS = {
  '1m': { interval: '1m', range: '5d', step: 60 },
  '5m': { interval: '5m', range: '10d', step: 300 },
  '15m': { interval: '15m', range: '1mo', step: 900 },
  '1H': { interval: '60m', range: '3mo', step: 3600 },
  '1D': { interval: '1d', range: '2y', step: 86400 },
}

/** Align + dedupe so Yahoo fetchAt / quote stamps never become a rogue tip bar. */
function sanitizeCandles(candles, stepSec) {
  const byTime = new Map()
  for (const c of candles) {
    if (!Number.isFinite(c.time) || !Number.isFinite(c.close)) continue
    const time =
      stepSec > 0 ? c.time - (c.time % stepSec) : c.time
    const open = Number.isFinite(c.open) ? c.open : c.close
    const close = c.close
    const high = Math.max(
      open,
      close,
      Number.isFinite(c.high) ? c.high : close,
    )
    const low = Math.min(
      open,
      close,
      Number.isFinite(c.low) ? c.low : close,
    )
    const volume = Math.max(0, c.volume || 0)
    const prev = byTime.get(time)
    if (prev) {
      byTime.set(time, {
        time,
        open: prev.open,
        high: Math.max(prev.high, high),
        low: Math.min(prev.low, low),
        close,
        volume: Math.max(prev.volume || 0, volume),
      })
    } else {
      byTime.set(time, { time, open, high, low, close, volume })
    }
  }
  return [...byTime.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, c]) => c)
}

async function fetchChart(symbol, interval, range) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 KEHAI-live-fetcher' },
  })
  if (!res.ok) throw new Error(`Yahoo ${res.status} ${symbol}`)
  return res.json()
}

/** Yahoo 1m rejects range=1mo; stitch 7-day windows (API keeps ~30d of M1). */
async function fetchChartPeriod(symbol, interval, period1, period2) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&period1=${period1}&period2=${period2}`
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 KEHAI-live-fetcher' },
  })
  if (!res.ok) throw new Error(`Yahoo ${res.status} ${symbol} ${period1}`)
  return res.json()
}

async function fetchUsdJpyMonthM1() {
  const end = Math.floor(Date.now() / 1000)
  const byTime = new Map()
  // 5×7d covers Yahoo's ~30d M1 lookback so 本月/通算 can be rebuilt.
  for (let i = 0; i < 5; i++) {
    const period2 = end - i * 7 * 86400
    const period1 = period2 - 7 * 86400
    try {
      const data = await fetchChartPeriod('USDJPY=X', '1m', period1, period2)
      const { candles } = toCandles(data, 60, 20_000)
      for (const c of candles) byTime.set(c.time, c)
    } catch (e) {
      console.error('usdjpy month chunk', period1, e.message || e)
    }
    await new Promise((r) => setTimeout(r, 200))
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time)
}

function toCandles(data, stepSec = 60, keep = 360) {
  const result = data?.chart?.result?.[0]
  const ts = result?.timestamp ?? []
  const q = result?.indicators?.quote?.[0]
  if (!q || !ts.length) throw new Error('empty chart')
  const candles = []
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i]
    const h = q.high?.[i]
    const l = q.low?.[i]
    const c = q.close?.[i]
    if (o == null || h == null || l == null || c == null) continue
    candles.push({
      time: ts[i],
      open: o,
      high: h,
      low: l,
      close: c,
      volume: q.volume?.[i] ?? 0,
    })
  }
  const clean = sanitizeCandles(candles, stepSec)
  const lastPrice =
    result?.meta?.regularMarketPrice ??
    (clean.length ? clean[clean.length - 1].close : null)
  if (clean.length && lastPrice != null) {
    const last = clean[clean.length - 1]
    last.close = lastPrice
    last.high = Math.max(last.high, lastPrice)
    last.low = Math.min(last.low, lastPrice)
  }
  return { candles: clean.slice(-keep), lastPrice }
}

const SQ_SYMBOLS = {
  USDJPY: 'USD/JPY',
  EURUSD: 'EUR/USD',
  GBPJPY: 'GBP/JPY',
  EURJPY: 'EUR/JPY',
  AUDUSD: 'AUD/USD',
  USDCHF: 'USD/CHF',
  GBPUSD: 'GBP/USD',
  NZDUSD: 'NZD/USD',
  CADJPY: 'CAD/JPY',
  EURGBP: 'EUR/GBP',
}

async function fetchSwissquote(pairPath) {
  const url = `https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/${pairPath}`
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 KEHAI-live-fetcher' },
  })
  if (!res.ok) throw new Error(`Swissquote ${res.status}`)
  const rows = await res.json()
  const prices = rows?.[0]?.spreadProfilePrices
  if (!Array.isArray(prices) || !prices.length) throw new Error('Swissquote empty')
  // Prefer tighter retail-like profiles when present
  const prefer = ['prime', 'premium', 'standard', 'market']
  let best = prices[0]
  for (const name of prefer) {
    const hit = prices.find((p) => p.spreadProfile === name)
    if (hit) {
      best = hit
      break
    }
  }
  const bid = Number(best.bid)
  const ask = Number(best.ask)
  if (!Number.isFinite(bid) || !Number.isFinite(ask)) throw new Error('Swissquote bad')
  return { bid, ask, mid: (bid + ask) / 2, profile: best.spreadProfile }
}

mkdirSync(OUT, { recursive: true })
const fetchedAt = Math.floor(Date.now() / 1000)
let ok = 0
let fail = 0
const ticks = {}
const failures = []

// FX ticks first (Swissquote BBO) — browser polls these every second
for (const [pairId, path] of Object.entries(SQ_SYMBOLS)) {
  try {
    const q = await fetchSwissquote(path)
    const payload = {
      pairId,
      source: 'Swissquote',
      fetchedAt,
      bid: q.bid,
      ask: q.ask,
      mid: q.mid,
      lastPrice: q.mid,
      profile: q.profile,
    }
    writeFileSync(join(OUT, `tick_${pairId}.json`), JSON.stringify(payload))
    ticks[pairId] = {
      fetchedAt,
      bid: q.bid,
      ask: q.ask,
      mid: q.mid,
    }
    ok++
    console.log('tick', pairId, q.bid, q.ask)
    await new Promise((r) => setTimeout(r, 120))
  } catch (e) {
    fail++
    failures.push(`tick:${pairId}:${e.message || e}`)
    console.error('tick fail', pairId, e.message || e)
  }
}

for (const [pairId, symbol] of Object.entries(SYMBOLS)) {
  for (const [tf, { interval, range, step }] of Object.entries(TFS)) {
    try {
      const data = await fetchChart(symbol, interval, range)
      // USDJPY 1m also ships ~28h (lab shadow / 本日・本月 need the whole JST day).
      const keep = pairId === 'USDJPY' && tf === '1m' ? 1700 : 360
      const { candles: all, lastPrice } = toCandles(data, step, keep)
      const candles = all.slice(-360)
      const payload = {
        pairId,
        timeframe: tf,
        source: 'Yahoo Finance',
        fetchedAt,
        lastPrice,
        candles,
      }
      const path = join(OUT, `${pairId}_${tf}.json`)
      writeFileSync(path, JSON.stringify(payload))
      if (keep > 360) {
        writeFileSync(
          join(OUT, `${pairId}_${tf}_day.json`),
          JSON.stringify({ ...payload, candles: all }),
        )
      }
      ok++
      console.log('ok', pairId, tf, lastPrice, candles.length)
      await new Promise((r) => setTimeout(r, 200))
    } catch (e) {
      fail++
      failures.push(`chart:${pairId}:${tf}:${e.message || e}`)
      console.error('fail', pairId, tf, e.message || e)
    }
  }
}

try {
  const month = await fetchUsdJpyMonthM1()
  if (month.length >= 1000) {
    writeFileSync(
      join(OUT, 'USDJPY_1m_month.json'),
      JSON.stringify({
        pairId: 'USDJPY',
        timeframe: '1m',
        source: 'Yahoo Finance',
        fetchedAt,
        lastPrice: month[month.length - 1]?.close ?? null,
        candles: month,
      }),
    )
    console.log('ok USDJPY 1m_month', month.length)
    ok++
  } else {
    console.error('USDJPY 1m_month short', month.length)
  }
} catch (e) {
  fail++
  failures.push(`chart:USDJPY:1m_month:${e.message || e}`)
  console.error('fail USDJPY 1m_month', e.message || e)
}

const total = ok + fail
const failRate = total ? Math.round((fail / total) * 1000) / 1000 : 1
const usdjpyTickOk = !!ticks.USDJPY
const meta = {
  fetchedAt,
  ok,
  fail,
  failRate,
  ticks,
  failures: failures.slice(0, 20),
  health: {
    usdjpyTickOk,
    failRate,
    ok,
    fail,
  },
}
writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 2))
console.log('done', { ok, fail, failRate, usdjpyTickOk, fetchedAt })
if (ok === 0 || !usdjpyTickOk) process.exit(1)
