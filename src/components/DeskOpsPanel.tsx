import type { FreshStatus } from '../lib/liveFreshness'
import { formatAgeSec } from '../lib/liveFreshness'

interface Check {
  id: string
  label: string
}

const CHECKS: Check[] = [
  { id: 'voice', label: '音声アンロック済み（ブラウザ許可）' },
  { id: 'fresh', label: 'レート鮮度が緑（停止中は入らない）' },
  { id: 'spread', label: '板スプレッド ≤0.5p を確認してから入る' },
  { id: 'news', label: '重要指標±30分は新規見送り' },
  { id: 'shock', label: '急変バナー中はエントリーしない' },
  { id: 'fill', label: '決済時にブローカー約定値を記録' },
  { id: 'journal', label: '週次でジャーナルを書き出してレビュー' },
  { id: 'backup', label: 'localStorage 成績のバックアップを取った' },
]

interface Props {
  entryBlock?: string | null
  spreadPips?: number | null
  fromLiveSpread?: boolean
  spreadWarn?: boolean
  freshness?: FreshStatus | null
}

/** Operator checklist — completes the desk loop beyond signals. */
export function DeskOpsPanel({
  entryBlock,
  spreadPips,
  fromLiveSpread,
  spreadWarn,
  freshness,
}: Props) {
  return (
    <section className="desk-ops" aria-label="運用チェック">
      <h2>運用デスク</h2>
      <p className="desk-ops-lead">
        Peak はサイン · あなたは執行 · ここは抜け漏れ防止
      </p>
      {entryBlock && (
        <p className="desk-ops-block" role="status">
          新規ブロック: {entryBlock}
        </p>
      )}
      {freshness && (
        <p className={`desk-ops-fresh fresh-${freshness.level}`}>
          鮮度 {freshness.label}
          {' · '}
          クォート {formatAgeSec(freshness.quoteAgeSec)}
          {freshness.metaAgeSec != null
            ? ` · CI ${formatAgeSec(freshness.metaAgeSec)}`
            : ''}
        </p>
      )}
      <p className={`desk-ops-spread${spreadWarn ? ' warn' : ''}`}>
        スプレッド{' '}
        {spreadPips != null ? `${spreadPips.toFixed(2)}p` : '—'}
        {fromLiveSpread ? '（ライブBBO）' : '（想定0.2p）'}
        {spreadWarn && !entryBlock ? ' · GMO想定より広い · 確認してから入る' : ''}
      </p>
      <ul className="desk-ops-list">
        {CHECKS.map((c) => (
          <li key={c.id}>{c.label}</li>
        ))}
      </ul>
    </section>
  )
}
