/**
 * Desk calendar day rolls at New York equity close (17:00 America/New_York),
 * not at Japan midnight.
 */

const NY_TZ = 'America/New_York'
/** NYSE cash close hour in America/New_York. */
export const NY_CLOSE_HOUR = 17

export interface NyParts {
  y: number
  m: number
  d: number
  h: number
  min: number
}

export function getNyParts(ms: number): NyParts {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: NY_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const bag: Record<string, string> = {}
  for (const p of f.formatToParts(new Date(ms))) {
    if (p.type !== 'literal') bag[p.type] = p.value
  }
  return {
    y: Number(bag.year),
    m: Number(bag.month),
    d: Number(bag.day),
    h: Number(bag.hour),
    min: Number(bag.minute),
  }
}

/** UTC ms for y-m-d hour:00 in America/New_York (DST-safe). */
export function nyLocalToUtc(
  y: number,
  m: number,
  d: number,
  hour: number,
): number {
  let t = Date.UTC(y, m - 1, d, hour + 5, 0, 0)
  for (let i = 0; i < 6; i++) {
    const p = getNyParts(t)
    const have = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min)
    const want = Date.UTC(y, m - 1, d, hour, 0)
    const delta = want - have
    if (delta === 0) break
    t += delta
  }
  return t
}

export interface NyDeskDayBounds {
  /** Inclusive start (previous/current NY close). */
  startMs: number
  /** Exclusive end (next NY close). */
  endMs: number
  /** Label for the desk day (NY calendar date of the session open side). */
  label: string
}

/**
 * Desk "today" window: [last NY 17:00, next NY 17:00).
 * Before 17:00 NY, the window still belongs to the prior session day.
 */
export function nyDeskDayBounds(nowMs: number): NyDeskDayBounds {
  const p = getNyParts(nowMs)
  const todayClose = nyLocalToUtc(p.y, p.m, p.d, NY_CLOSE_HOUR)
  const startMs = nowMs < todayClose ? todayClose - 86_400_000 : todayClose
  const endMs = startMs + 86_400_000
  const open = getNyParts(startMs)
  const label = `${open.y}-${String(open.m).padStart(2, '0')}-${String(open.d).padStart(2, '0')}`
  return { startMs, endMs, label }
}

/** True when we just crossed NY close (for forced calendar refresh). */
export function crossedNyClose(prevMs: number, nowMs: number): boolean {
  if (nowMs <= prevMs) return false
  return nyDeskDayBounds(prevMs).endMs !== nyDeskDayBounds(nowMs).endMs
}
