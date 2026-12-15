/**
 * Anomaly reason hunt for desk shocks + related/mover context charts.
 * Calendar-driven moves suppress the reason popup (指標ボックスが担当).
 */

import {
  investigateShockCause,
  type ShockCauseReport,
} from './shockCause'
import type { ContextLink } from './contextWatch'
import type { CalendarEvent, Headline } from './newsFeed'
import type { ShockHit } from './shockDetect'
import { getPair, type PairId } from './pairs'
import { translateHeadline } from './jaHeadline'
import { translateEventTitle } from './jaNews'

/** How long we keep re-checking news after a hit (target: answer within 60s). */
export const ANOMALY_HUNT_MS = 60_000

/** Burst refresh cadence while hunting. */
export const ANOMALY_BOOST_POLL_MS = 8_000

export interface AnomalyCause extends ShockCauseReport {
  /** True when a high-importance calendar print explains the move. */
  calendarDriven: boolean
  /** Show the side popup (false when 経済指標 already covers it). */
  showPopup: boolean
  sourceKind: 'calendar' | 'speech' | 'headline' | 'unknown'
}

export type AnomalyKind = 'desk' | 'related' | 'mover'

export interface DeskAnomaly {
  id: string
  pairId: PairId
  pairLabel: string
  kind: AnomalyKind
  dir: 'UP' | 'DOWN'
  pips: number
  label: string
  cause: AnomalyCause
  atMs: number
  huntUntilMs: number
  /** Context mover range % when kind is related/mover. */
  movePct?: number
}

function classifyPrimary(
  events: CalendarEvent[],
  headlines: Headline[],
  nowSec: number,
  report: ShockCauseReport,
): Pick<AnomalyCause, 'calendarDriven' | 'showPopup' | 'sourceKind'> {
  const lookback = 45 * 60
  const lookfwd = 10 * 60
  const nearby = events
    .filter(
      (e) =>
        e.importance >= 3 &&
        e.time >= nowSec - lookback &&
        e.time <= nowSec + lookfwd,
    )
    .sort(
      (a, b) =>
        Math.abs(a.time - nowSec) - Math.abs(b.time - nowSec) ||
        b.importance - a.importance,
    )
  const primary = nearby[0]
  if (primary?.kind === 'calendar' && primary.importance >= 3) {
    return {
      calendarDriven: true,
      showPopup: false,
      sourceKind: 'calendar',
    }
  }
  if (primary?.kind === 'speech') {
    return {
      calendarDriven: false,
      showPopup: true,
      sourceKind: 'speech',
    }
  }
  if (
    report.primaryTitle &&
    headlines.some((h) => h.title.includes(report.primaryTitle!))
  ) {
    return {
      calendarDriven: false,
      showPopup: true,
      sourceKind: 'headline',
    }
  }
  return {
    calendarDriven: false,
    showPopup: true,
    sourceKind: nearby.length ? 'speech' : 'unknown',
  }
}

export function investigateAnomalyCause(opts: {
  hit: ShockHit
  events: CalendarEvent[]
  headlines: Headline[]
  nowSec?: number
}): AnomalyCause {
  const nowSec = opts.nowSec ?? Date.now() / 1000
  const base = investigateShockCause({
    hit: opts.hit,
    events: opts.events,
    headlines: opts.headlines,
    nowSec,
  })
  const cls = classifyPrimary(
    opts.events,
    opts.headlines,
    nowSec,
    base,
  )
  return { ...base, ...cls }
}

const CONTEXT_HEAD_RE =
  /戦争|侵攻|地政|制裁|停戦|原油|石油|OPEC|金利|利上げ|利下げ|FOMC|日銀|ECB|CPI|雇用|NFP|VIX|半導体|AI|ビットコイン|BTC|黄金|金価格|ゴールド|ドル指数|DXY|パウエル|ラガルド|植田|要人|声明|紛争|株|先物|国債|利回り|リスクオフ|リスクオン|急騰|急落|介入/i

/** Per-driver boost keywords so mover hunts hit relevant headlines fast. */
const DRIVER_HEAD_RE: Partial<Record<PairId, RegExp>> = {
  USOIL: /原油|石油|OPEC|WTI|Brent|油|energy|oil/i,
  XAU: /金価格|ゴールド|金相場|gold|XAU|貴金属/i,
  DXY: /ドル指数|DXY|ドル高|ドル安|ドル買い|ドル売り|Greenback/i,
  US10Y: /米国債|10年債|利回り|Treasury|yield|債券/i,
  VIX: /VIX|恐怖指数|ボラティリティ|リスクオフ|急落警戒/i,
  NASDAQ: /ナスダック|NASDAQ|ハイテク|Tech|エヌビディア|NVIDIA|AI株/i,
  SOX: /SOX|半導体|Semi|TSMC|エヌビディア|NVIDIA|チップ/i,
  DOW: /ダウ|Dow|NY株|米国株|ウォール街/i,
  NIKKEI: /日経|日本株|東証|TOPIX|日銀/i,
  BTC: /ビットコイン|BTC|暗号資産|仮想通貨|crypto|Bitcoin/i,
}

function cleanHead(title: string): string {
  const stripped = title
    .replace(
      /^(Reuters|FJ|ForexLive|Investing|FirstSquawk|DeItaone|LiveSquawk|FXStreet|InvestingLive|トランプ|ベッセント|ロイター|ブルームバーグ|日経)\s*·\s*/i,
      '',
    )
    .trim()
  return translateHeadline(stripped)
}

function pickBoostHeadline(
  headlines: Headline[],
  nowSec: number,
  driverId: PairId,
): Headline | undefined {
  const driverRe = DRIVER_HEAD_RE[driverId]
  const windowSec = 3 * 3600
  const scored = headlines
    .filter((h) => h.time >= nowSec - windowSec)
    .map((h) => {
      let score = h.importance ?? 2
      if (driverRe?.test(h.title)) score += 4
      else if (CONTEXT_HEAD_RE.test(h.title)) score += 2
      else score -= 1
      // fresher = better
      const ageMin = (nowSec - h.time) / 60
      if (ageMin <= 20) score += 2
      else if (ageMin <= 60) score += 1
      return { h, score }
    })
    .filter((x) => x.score >= 3)
    .sort(
      (a, b) =>
        b.score - a.score || b.h.time - a.h.time,
    )
  return scored[0]?.h
}

/**
 * Reason hunt when a related/mover context chart appears.
 */
export function investigateContextAnomaly(opts: {
  link: ContextLink
  kind: 'related' | 'mover'
  events: CalendarEvent[]
  headlines: Headline[]
  nowSec?: number
}): AnomalyCause {
  const nowSec = opts.nowSec ?? Date.now() / 1000
  const dirUp = opts.link.changePct >= 0 || opts.link.corr >= 0
  const hit: ShockHit = {
    direction: dirUp ? 'UP' : 'DOWN',
    pips: Math.max(1, Math.round(Math.abs(opts.link.movePct) * 10)),
    windowSec: 18 * 60,
    label: opts.kind === 'mover' ? '変動' : '関連',
    price: 0,
    thresholdPips: 1,
  }
  const base = investigateAnomalyCause({
    hit,
    events: opts.events,
    headlines: opts.headlines,
    nowSec,
  })

  // Prefer context-flavored summary when we only have a generic flow note.
  const pair = getPair(opts.link.id).label
  const move = opts.link.movePct
  const tag = opts.kind === 'mover' ? '変動' : '関連'
  const boostHead = pickBoostHeadline(opts.headlines, nowSec, opts.link.id)

  if (base.sourceKind === 'unknown' || base.confidence === 'low') {
    if (boostHead) {
      const title = cleanHead(boostHead.title)
      return {
        ...base,
        summary: `${pair}${tag}の主因候補: ニュース「${title}」`,
        details: [
          `${tag} · 値幅 ${move.toFixed(2)}%`,
          opts.link.reason,
          `関連ニュース: ${title}`,
          'ブースト探索 · 60秒以内更新',
        ].slice(0, 4),
        confidence: DRIVER_HEAD_RE[opts.link.id]?.test(boostHead.title)
          ? 'high'
          : 'medium',
        primaryTitle: boostHead.title,
        calendarDriven: false,
        showPopup: true,
        sourceKind: 'headline',
      }
    }
    return {
      ...base,
      summary: `${pair}${tag}: ${opts.link.reason || '理由探索中'}（値幅 ${move.toFixed(2)}%）· 60秒ブースト探索中`,
      details: [
        `${tag} · 値幅 ${move.toFixed(2)}%`,
        opts.link.corr
          ? `ドル円相関 ${opts.link.corr.toFixed(2)}`
          : '相関弱',
        '指標・要人・ニュースを高速探索中',
      ],
      showPopup: true,
      calendarDriven: false,
      sourceKind: 'unknown',
      confidence: 'low',
    }
  }

  // Even when calendar/speech already scored, attach driver-matched news.
  if (boostHead && base.sourceKind !== 'headline') {
    return {
      ...base,
      summary: `${pair}${tag} · ${base.summary}`,
      details: [
        `${tag} · 値幅 ${move.toFixed(2)}%`,
        `関連ニュース: ${cleanHead(boostHead.title)}`,
        ...base.details,
      ].slice(0, 4),
    }
  }

  if (base.calendarDriven) {
    return {
      ...base,
      summary: `${pair}${tag}は経済指標由来の可能性（${translateEventTitle(base.primaryTitle ?? '') || '指標'}）`,
      showPopup: false,
    }
  }

  return {
    ...base,
    summary: `${pair}${tag} · ${base.summary}`,
    details: [
      `${tag} · 値幅 ${move.toFixed(2)}%`,
      ...base.details,
    ].slice(0, 4),
  }
}

export function buildContextAnomaly(opts: {
  link: ContextLink
  kind: 'related' | 'mover'
  events: CalendarEvent[]
  headlines: Headline[]
  nowMs?: number
}): DeskAnomaly {
  const nowMs = opts.nowMs ?? Date.now()
  const cause = investigateContextAnomaly({
    link: opts.link,
    kind: opts.kind,
    events: opts.events,
    headlines: opts.headlines,
    nowSec: nowMs / 1000,
  })
  const dirUp = opts.link.changePct >= 0
  return {
    id: `ctx-${opts.kind}-${opts.link.id}-${nowMs}`,
    pairId: opts.link.id,
    pairLabel: getPair(opts.link.id).label,
    kind: opts.kind,
    dir: dirUp ? 'UP' : 'DOWN',
    pips: Math.max(1, Math.round(Math.abs(opts.link.movePct) * 10)),
    label: opts.kind === 'mover' ? '変動' : '関連',
    cause,
    atMs: nowMs,
    huntUntilMs: nowMs + ANOMALY_HUNT_MS,
    movePct: opts.link.movePct,
  }
}

export function huntRemainSec(anomaly: DeskAnomaly, nowMs: number): number {
  return Math.max(0, Math.ceil((anomaly.huntUntilMs - nowMs) / 1000))
}
