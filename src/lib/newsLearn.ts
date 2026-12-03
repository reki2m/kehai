/**
 * 急変のときに一緒にいた見出しから、帯へ出す話題を覚える。
 * 静的な重要度に、繰り返した話題だけを足す。
 */
import {
  scoreHeadlineImportance,
  type Headline,
  type Importance,
} from './newsFeed'

const LS = 'kehai.newsLearn.v1'
const STOP = new Set([
  'with', 'from', 'this', 'that', 'have', 'will', 'reuters', 'http', 'https',
  'firstsquawk', 'deitaone', 'livesquawk', 'about', 'after', 'before', 'their',
  'there', 'would', 'could', 'should', 'today', 'says', 'said',
])

type Store = { tokens: Record<string, number> }

const store: Store = { tokens: {} }

function load(): void {
  try {
    const raw = localStorage.getItem(LS)
    if (!raw) return
    const parsed = JSON.parse(raw) as Store
    if (parsed?.tokens && typeof parsed.tokens === 'object') {
      store.tokens = parsed.tokens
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
  const t = title.normalize('NFKC')
  const ja = t.match(/[\u3040-\u30ff\u4e00-\u9fff]{2,}/g) ?? []
  const en = (t.match(/[A-Za-z]{4,}/g) ?? [])
    .map((w) => w.toLowerCase())
    .filter((w) => !STOP.has(w))
  return [...new Set([...ja, ...en])].slice(0, 8)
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
