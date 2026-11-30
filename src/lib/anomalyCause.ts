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
import { translateEventTitle } from './jaNews'

/** How long we keep re-checking news after a hit. */
export const ANOMALY_HUNT_MS = 3 * 60_000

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
  const lookback = 20 * 60
  const lookfwd = 3 * 60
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
  /戦争|侵攻|地政|制裁|停戦|原油|石油|OPEC|金利|利上げ|利下げ|FOMC|日銀|ECB|CPI|雇用|NFP|VIX|半導体|AI|ビットコイン|BTC|黄金|金価格|ドル指数|DXY|パウエル|ラガルド|植田|要人|声明|紛争/i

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
  if (base.sourceKind === 'unknown' || base.confidence === 'low') {
    const head = opts.headlines
      .filter(
        (h) =>
          h.time >= nowSec - 90 * 60 && CONTEXT_HEAD_RE.test(h.title),
      )
      .sort((a, b) => b.time - a.time)[0]
    if (head) {
      return {
        ...base,
        summary: `${pair}${tag}の主因候補: ニュース「${head.title.replace(/^Reuters ·\s*/i, '')}」`,
        details: [
          `${tag} · 値幅 ${move.toFixed(2)}%`,
          opts.link.reason,
          `関連ニュース: ${head.title.replace(/^Reuters ·\s*/i, '')}`,
        ].slice(0, 4),
        confidence: 'medium',
        primaryTitle: head.title,
        calendarDriven: false,
        showPopup: true,
        sourceKind: 'headline',
      }
    }
    return {
      ...base,
      summary: `${pair}${tag}: ${opts.link.reason || '理由探索中'}（値幅 ${move.toFixed(2)}%）`,
      details: [
        `${tag} · 値幅 ${move.toFixed(2)}%`,
        opts.link.corr
          ? `ドル円相関 ${opts.link.corr.toFixed(2)}`
          : '相関弱',
        '指標・要人・ニュースを探索中',
      ],
      showPopup: true,
      calendarDriven: false,
      sourceKind: 'unknown',
      confidence: 'low',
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
