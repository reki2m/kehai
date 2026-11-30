export type PairId =
  | 'USDJPY'
  | 'EURUSD'
  | 'GBPJPY'
  | 'EURJPY'
  | 'AUDJPY'
  | 'AUDUSD'
  | 'USDCHF'
  | 'GBPUSD'
  | 'NZDUSD'
  | 'CADJPY'
  | 'EURGBP'
  | 'USOIL'
  | 'NIKKEI'
  | 'DOW'
  | 'NASDAQ'
  | 'SOX'
  | 'VIX'
  | 'DXY'
  | 'US10Y'
  | 'XAU'
  | 'BTC'

export type AssetKind = 'fx' | 'energy' | 'index' | 'vol' | 'rates' | 'metal'

export type Timeframe = '1m' | '5m' | '15m' | '1H' | '4H' | '1D'

export interface PairMeta {
  id: PairId
  label: string
  base: string
  quote: string
  kind: AssetKind
  /** Minimum price increment (1 pip / 1 pt). */
  pip: number
  digits: number
  /** Stop / take in pip (or point) units. */
  sl: number
  tp: number
  unit: 'pips' | 'pts'
  seed: number
  open: number
  /** Synthetic series relative volatility hint. */
  volFrac: number
  /**
   * false = context watch only (oil/Nikkei/Dow/VIX/DXY/10Y/gold).
   * Never used as a trade target in the board.
   */
  tradeable?: boolean
}

export const PAIRS: PairMeta[] = [
  {
    id: 'USDJPY',
    label: 'ドル円',
    base: 'USD',
    quote: 'JPY',
    kind: 'fx',
    pip: 0.01,
    digits: 3,
    sl: 7,
    tp: 10,
    unit: 'pips',
    seed: 1542,
    open: 158.93,
    volFrac: 0.00035,
  },
  {
    id: 'EURUSD',
    label: 'EUR/USD',
    base: 'EUR',
    quote: 'USD',
    kind: 'fx',
    pip: 0.0001,
    digits: 5,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 8831,
    open: 1.0842,
    volFrac: 0.00055,
  },
  {
    id: 'GBPJPY',
    label: 'GBP/JPY',
    base: 'GBP',
    quote: 'JPY',
    kind: 'fx',
    pip: 0.01,
    digits: 3,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 2204,
    open: 191.48,
    volFrac: 0.0004,
  },
  {
    id: 'EURJPY',
    label: 'EUR/JPY',
    base: 'EUR',
    quote: 'JPY',
    kind: 'fx',
    pip: 0.01,
    digits: 3,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 6677,
    open: 164.12,
    volFrac: 0.00038,
  },
  {
    id: 'AUDJPY',
    label: 'オージー円',
    base: 'AUD',
    quote: 'JPY',
    kind: 'fx',
    pip: 0.01,
    digits: 3,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 6688,
    open: 103.5,
    volFrac: 0.00042,
  },
  {
    id: 'AUDUSD',
    label: 'AUD/USD',
    base: 'AUD',
    quote: 'USD',
    kind: 'fx',
    pip: 0.0001,
    digits: 5,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 4410,
    open: 0.6528,
    volFrac: 0.00055,
  },
  {
    id: 'USDCHF',
    label: 'USD/CHF',
    base: 'USD',
    quote: 'CHF',
    kind: 'fx',
    pip: 0.0001,
    digits: 5,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 9912,
    open: 0.8745,
    volFrac: 0.0005,
  },
  {
    id: 'GBPUSD',
    label: 'GBP/USD',
    base: 'GBP',
    quote: 'USD',
    kind: 'fx',
    pip: 0.0001,
    digits: 5,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 1201,
    open: 1.265,
    volFrac: 0.00055,
  },
  {
    id: 'NZDUSD',
    label: 'NZD/USD',
    base: 'NZD',
    quote: 'USD',
    kind: 'fx',
    pip: 0.0001,
    digits: 5,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 1302,
    open: 0.595,
    volFrac: 0.0006,
  },
  {
    id: 'CADJPY',
    label: 'CAD/JPY',
    base: 'CAD',
    quote: 'JPY',
    kind: 'fx',
    pip: 0.01,
    digits: 3,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 1403,
    open: 112.5,
    volFrac: 0.0004,
  },
  {
    id: 'EURGBP',
    label: 'EUR/GBP',
    base: 'EUR',
    quote: 'GBP',
    kind: 'fx',
    pip: 0.0001,
    digits: 5,
    sl: 2.5,
    tp: 5.0,
    unit: 'pips',
    seed: 1504,
    open: 0.842,
    volFrac: 0.00045,
  },
  {
    id: 'USOIL',
    label: '原油 WTI',
    base: 'CL',
    quote: 'USD',
    kind: 'energy',
    pip: 0.01,
    digits: 2,
    sl: 8,
    tp: 16,
    unit: 'pts',
    seed: 7103,
    open: 78.5,
    volFrac: 0.0045,
    tradeable: false,
  },
  {
    id: 'NIKKEI',
    label: '日経先物',
    base: 'NK',
    quote: 'JPY',
    kind: 'index',
    pip: 5,
    digits: 0,
    sl: 40,
    tp: 80,
    unit: 'pts',
    seed: 3344,
    open: 39000,
    volFrac: 0.0012,
    tradeable: false,
  },
  {
    id: 'DOW',
    label: 'ダウ先物',
    base: 'YM',
    quote: 'USD',
    kind: 'index',
    pip: 1,
    digits: 0,
    sl: 20,
    tp: 40,
    unit: 'pts',
    seed: 5566,
    open: 42500,
    volFrac: 0.001,
    tradeable: false,
  },
  {
    id: 'NASDAQ',
    label: 'ナスダック',
    base: 'NDX',
    quote: 'USD',
    kind: 'index',
    pip: 0.25,
    digits: 2,
    sl: 40,
    tp: 80,
    unit: 'pts',
    seed: 5577,
    open: 27000,
    volFrac: 0.0012,
    tradeable: false,
  },
  {
    id: 'SOX',
    label: '半導体 SOX',
    base: 'SOX',
    quote: 'IDX',
    kind: 'index',
    pip: 0.01,
    digits: 2,
    sl: 30,
    tp: 60,
    unit: 'pts',
    seed: 5588,
    open: 9500,
    volFrac: 0.0015,
    tradeable: false,
  },
  {
    id: 'BTC',
    label: 'ビットコイン',
    base: 'BTC',
    quote: 'USD',
    kind: 'index',
    pip: 1,
    digits: 0,
    sl: 200,
    tp: 400,
    unit: 'pts',
    seed: 7788,
    open: 58000,
    volFrac: 0.004,
    tradeable: false,
  },
  {
    id: 'VIX',
    label: '恐怖指数 VIX',
    base: 'VIX',
    quote: 'IDX',
    kind: 'vol',
    pip: 0.01,
    digits: 2,
    sl: 25,
    tp: 50,
    unit: 'pts',
    seed: 8890,
    open: 18.5,
    volFrac: 0.012,
    tradeable: false,
  },
  {
    id: 'DXY',
    label: 'ドル指数 DXY',
    base: 'DXY',
    quote: 'IDX',
    kind: 'index',
    pip: 0.01,
    digits: 2,
    sl: 20,
    tp: 40,
    unit: 'pts',
    seed: 9012,
    open: 104.2,
    volFrac: 0.0008,
    tradeable: false,
  },
  {
    id: 'US10Y',
    label: '米10年債利回り',
    base: 'TNX',
    quote: 'USD',
    kind: 'rates',
    pip: 0.001,
    digits: 3,
    sl: 8,
    tp: 16,
    unit: 'pts',
    seed: 9123,
    open: 4.25,
    volFrac: 0.004,
    tradeable: false,
  },
  {
    id: 'XAU',
    label: '金先物',
    base: 'XAU',
    quote: 'USD',
    kind: 'metal',
    pip: 0.1,
    digits: 1,
    sl: 15,
    tp: 30,
    unit: 'pts',
    seed: 9234,
    open: 2650,
    volFrac: 0.0025,
    tradeable: false,
  },
]

export const TIMEFRAMES: { id: Timeframe; label: string; seconds: number }[] = [
  { id: '1m', label: '1分', seconds: 60 },
  { id: '5m', label: '5分', seconds: 300 },
  { id: '15m', label: '15分', seconds: 900 },
  { id: '1H', label: '1時間', seconds: 3600 },
  { id: '4H', label: '4時間', seconds: 14400 },
  { id: '1D', label: '日足', seconds: 86400 },
]

export function getPair(id: PairId): PairMeta {
  return PAIRS.find((p) => p.id === id) ?? PAIRS[0]
}

export function unitLabel(pair: PairMeta): string {
  return pair.unit === 'pips' ? 'ピプス' : 'ポイント'
}
