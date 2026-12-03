/**
 * Summarize the desk's learn export for review in the repo.
 * Input:  backtest/out/learn_export.json  (desk → 「本体へ書き出し」)
 * Output: backtest/out/learn_export_summary.json + stdout
 *
 * Run: npx --yes tsx scripts/summarize_learn_export.ts [path]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { summarizeByPair, summarizeBySession } from '../src/lib/sessionStats.ts'
import { getPair, type PairId } from '../src/lib/pairs.ts'
import type { LearnExport } from '../src/lib/learnExport.ts'
import type { TraderMode } from '../src/lib/traderBrain.ts'

// Inline to avoid importing traderBrain (pulls live desk chain).
function modeLabel(mode: TraderMode): string {
  switch (mode) {
    case 'attack':
      return '攻勢'
    case 'defend':
      return '守勢'
    case 'pause':
      return '休場学習'
    default:
      return '通常'
  }
}

const path = process.argv[2] ?? 'backtest/out/learn_export.json'

if (!existsSync(path)) {
  console.log(
    'learn export not found: ' + path +
    '\nデスクの自立トレーダーから「本体へ書き出し」を押し、ファイルをリポジトリへ保存してください。',
  )
  process.exit(0)
}

const exp = JSON.parse(readFileSync(path, 'utf8')) as LearnExport
if (exp.app !== 'kehai' || exp.kind !== 'learn-export') {
  console.error('not a kehai learn export: ' + path)
  process.exit(1)
}

const p = exp.brain.policy
const stats = exp.stats
const closed = stats.closed ?? []
const net = Math.round(closed.reduce((s, t) => s + t.pnlPips, 0) * 10) / 10
const wins = closed.filter((t) => t.pnlPips > 0).length
const wr = closed.length ? Math.round((wins / closed.length) * 1000) / 10 : 0

const labelOf = (id: string) => {
  try {
    return getPair(id as PairId).label
  } catch {
    return id
  }
}
const pairs = summarizeByPair(stats, undefined, labelOf)
const sessions = summarizeBySession(stats)

const recs: string[] = []
if (p.paused) recs.push(`休場中（${p.pauseReason ?? '理由なし'}）→ 再開条件を確認`)
for (const r of pairs.filter((r) => r.weak)) {
  recs.push(`${r.label}弱(${r.netPips >= 0 ? '+' : ''}${r.netPips}p/${r.trades}本)→推奨下げ`)
}
for (const r of sessions.filter((r) => r.weak && !r.disabled)) {
  recs.push(`${r.label}弱(${r.netPips.toFixed(0)}p) → 帯停止を検討`)
}
if (closed.length === 0) recs.push('決済なし → 学習材料なし')

const recent = [...(exp.journal ?? [])]
  .sort((a, b) => b.at - a.at)
  .slice(0, 12)
  .map((e) => ({
    at: new Date(e.at).toISOString(),
    kind: e.kind,
    text: e.text,
  }))

const summary = {
  app: 'kehai',
  kind: 'learn-export-summary',
  exportedAt: exp.exportedAt,
  summarizedAt: new Date().toISOString(),
  mode: modeLabel(p.mode),
  lesson: p.lesson,
  rollingNet: p.rollingNet,
  rollingWr: p.rollingWr,
  tradesLearned: p.tradesLearned,
  paused: p.paused,
  policy: {
    adxMin: p.adxMin,
    adxPrime: p.adxPrime,
    minAtrPips: p.minAtrPips,
    entryCooldownBars: p.entryCooldownBars,
    maxHoldBars: p.maxHoldBars,
    slPips: p.slPips,
    tpPips: p.tpPips,
    beTriggerPips: p.beTriggerPips,
    beLockPips: p.beLockPips,
    dailyLossCapPips: p.dailyLossCapPips,
    softAvoidPairs: p.softAvoidPairs,
  },
  totals: { trades: closed.length, wins, winRate: wr, netPips: net },
  pairs,
  sessions,
  open: stats.open
    ? {
        pairId: stats.open.pairId,
        side: stats.open.side,
        session: stats.open.session,
        expectedEntry: stats.open.expectedEntry,
        openedAt: new Date(stats.open.openedAt).toISOString(),
      }
    : null,
  disabledSessions: stats.disabledSessions,
  recentJournal: recent,
  recommendations: recs,
}

mkdirSync('backtest/out', { recursive: true })
writeFileSync('backtest/out/learn_export_summary.json', JSON.stringify(summary, null, 2))

console.log(`exportedAt: ${exp.exportedAt}`)
console.log(`mode: ${summary.mode} · ${p.lesson}`)
console.log(`trades: ${closed.length} · WR ${wr}% · net ${net}p`)
console.log(`pairs: ${pairs.map((r) => `${r.label} ${r.netPips}p/${r.trades}本${r.weak ? '(弱)' : ''}`).join(' · ') || '(なし)'}`)
console.log(`sessions: ${sessions.map((r) => `${r.label} ${r.netPips.toFixed(0)}p${r.weak ? '(弱)' : ''}`).join(' · ')}`)
if (recs.length) {
  console.log('recommendations:')
  for (const r of recs) console.log(` - ${r}`)
}
console.log('wrote backtest/out/learn_export_summary.json')
