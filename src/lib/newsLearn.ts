/**
 * 急変トピックの学習 + 複数ソースの重複整理。
 * 同じ話題は先に届いたソースを残し、勝ったソースを覚える。
 */
import {
  scoreHeadlineImportance,
  type Headline,
  type Importance,
} from './newsFeed'

const LS = 'kehai.newsLearn.v1'
const STOP = new Set([
  'with', 'from', 'this', 'that', 'have', 'will', 'reuters', 'http', 'https',
  'firstsquawk', 'deitaone', 'livesquawk', 'forexlive', 'investing', 'about',
  'after', 'before', 'their', 'there', 'would', 'could', 'should', 'today',
  'says', 'said', 'actual', 'forecast', 'previous',
])

/** Lower = preferred when arrival times are close. */
const SOURCE_SPEED: Record<string, number> = {
  FJ: 1,
  'X · FJ': 1,
  'X · FirstSquawk': 2,
  'X · DeItaone': 2,
  'X · LiveSquawk': 2,
  'X · FXStreet': 2,
  'X · InvestingLive': 2,
  ForexLive: 3,
  Investing: 4,
  'X · Timiraos': 4,
  'X · ロイター': 5,
  'X · ブルームバーグ': 5,
  'X · FRB': 5,
  'X · ECB': 5,
  'X · 日銀': 5,
  'X · BOJ': 5,
  'X · 日経': 6,
  Reuters: 6,
  'X · トランプ': 7,
  'X · ベッセント': 7,
}

type Store = {
  tokens: Record<string, number>
  /** fingerprint → source that usually arrives first */
  winners: Record<string, string>
}

const store: Store = { tokens: {}, winners: {} }

function load(): void {
  try {
    const raw = localStorage.getItem(LS)
    if (!raw) return
    const parsed = JSON.parse(raw) as Partial<Store>
    if (parsed?.tokens && typeof parsed.tokens === 'object') {
      store.tokens = parsed.tokens
    }
    if (parsed?.winners && typeof parsed.winners === 'object') {
      store.winners = parsed.winners
    }
  } catch {
    /* ignore */
  }
}

function save(): void {
  try {
    localStorage.setItem(LS, JSON.stringify(store))
  } catch {
    /* ignore */
  }
}

load()

export function newsTokens(title: string): string[] {
  const t = title
    .normalize('NFKC')
    .replace(
      /^(FJ|ForexLive|Investing|Reuters|FirstSquawk|DeItaone|LiveSquawk|FXStreet|InvestingLive|Timiraos|KathyLien|Chandler|PipCzar|JamesChen|FRB|ECB|日銀|BOJ|JFX小林|石川久美子|井口喜雄|YEN蔵|トランプ|ベッセント|ロイター|ブルームバーグ|日経)\s*·\s*/i,
      '',
    )
  const ja = t.match(/[\u3040-\u30ff\u4e00-\u9fff]{2,}/g) ?? []
  const en = (t.match(/[A-Za-z]{4,}/g) ?? [])
    .map((w) => w.toLowerCase())
    .filter((w) => !STOP.has(w))
  const nums = t.match(/\d+(?:\.\d+)?%?/g) ?? []
  return [...new Set([...ja, ...en, ...nums])].slice(0, 10)
}

/** Stable cluster key from the strongest tokens. */
export function storyFingerprint(title: string): string {
  const toks = newsTokens(title)
    .map((t) => t.toLowerCase())
    .sort()
  return toks.slice(0, 5).join('|')
}

function sourceRank(source?: string): number {
  if (!source) return 50
  if (SOURCE_SPEED[source] != null) return SOURCE_SPEED[source]!
  if (source.startsWith('X ·')) return 8
  return 40
}

/** 急変と一緒に来た重要見出しを、次回の帯判定へ覚える。 */
export function learnFromHeadlines(headlines: Headline[], nowSec: number): void {
  const ranked = headlines
    .filter((h) => {
      const age = nowSec - h.time
      const imp = h.importance ?? scoreHeadlineImportance(h.title)
      return age >= 0 && age <= 3 * 3600 && imp >= 4
    })
    .sort((a, b) => b.time - a.time)
    .slice(0, 3)
  if (!ranked.length) return
  for (const h of ranked) {
    for (const tok of newsTokens(h.title)) {
      store.tokens[tok] = Math.min(20, (store.tokens[tok] ?? 0) + 1)
    }
  }
  save()
}

/** 同じ話題が急変と何度も揃ったぶん。0〜2。 */
export function learnedBoost(title: string): number {
  let n = 0
  for (const tok of newsTokens(title)) {
    if ((store.tokens[tok] ?? 0) >= 3) n += 1
  }
  return Math.min(2, n)
}

export function bandImportance(title: string): Importance {
  const base = scoreHeadlineImportance(title)
  return Math.min(5, base + learnedBoost(title)) as Importance
}

/** 帯に載せるのは、静的に重要か、学習で重要になったものだけ。 */
export function isBandWorthy(title: string): boolean {
  return bandImportance(title) >= 4
}

function overlapScore(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0
  const sb = new Set(b)
  let hit = 0
  for (const t of a) if (sb.has(t)) hit += 1
  return hit / Math.min(a.length, b.length)
}

/**
 * Drop near-duplicate stories across wires.
 * Keeps the earliest print; close ties prefer the learned fast source.
 * Remembers which source won each fingerprint.
 */
export function dedupeLearnedHeadlines(headlines: Headline[]): Headline[] {
  const sorted = [...headlines].sort(
    (a, b) =>
      a.time - b.time ||
      sourceRank(a.source) - sourceRank(b.source) ||
      (b.importance ?? 0) - (a.importance ?? 0),
  )
  const kept: Headline[] = []
  const keptToks: string[][] = []
  const keptFp: string[] = []

  for (const h of sorted) {
    const toks = newsTokens(h.title)
    const fp = storyFingerprint(h.title)
    let dupAt = -1
    for (let i = 0; i < kept.length; i++) {
      const other = kept[i]!
      // Same wire can post sequential updates — only collapse across sources.
      if ((h.source || '') === (other.source || '')) continue
      const sameFp = fp.length >= 8 && fp === keptFp[i]
      const overlap = overlapScore(toks, keptToks[i]!)
      const closeTime = Math.abs(h.time - other.time) <= 30 * 60
      if ((sameFp || overlap >= 0.6) && closeTime) {
        dupAt = i
        break
      }
    }
    if (dupAt < 0) {
      kept.push(h)
      keptToks.push(toks)
      keptFp.push(fp)
      continue
    }
    const winner = kept[dupAt]!
    const learned = store.winners[fp]
    // Later copy: only replace if clearly faster source and not much later.
    const newerButFaster =
      h.time - winner.time <= 120 &&
      (sourceRank(h.source) < sourceRank(winner.source) ||
        (learned != null && h.source === learned && h.source !== winner.source))
    if (newerButFaster) {
      kept[dupAt] = h
      keptToks[dupAt] = toks
      keptFp[dupAt] = fp
      if (fp.length >= 8 && h.source) {
        store.winners[fp] = h.source
      }
    } else if (fp.length >= 8 && winner.source) {
      store.winners[fp] = winner.source
    }
  }

  // Cap winners map
  const keys = Object.keys(store.winners)
  if (keys.length > 400) {
    for (const k of keys.slice(0, keys.length - 300)) delete store.winners[k]
  }
  save()

  return kept.sort(
    (a, b) =>
      b.time - a.time ||
      (b.importance ?? 0) - (a.importance ?? 0) ||
      sourceRank(a.source) - sourceRank(b.source),
  )
}
