import type { FreshStatus } from '../lib/liveFreshness'
import { formatAgeSec } from '../lib/liveFreshness'
import { LAB_DONCHIAN_SPEC } from '../lib/labDonchian'
import type { SlipStatus } from '../lib/slipGuard'

interface Check {
  id: string
  label: string
}

const CHECKS: Check[] = [
  { id: 'voice', label: '音声アンロック済み（ブラウザ許可）' },
  { id: 'fresh', label: 'レート鮮度が緑（停止中は入らない）' },
  { id: 'slip', label: '約定ズレが過大なら入らない（記録必須）' },
  { id: 'spread', label: '想定スプレッドは銘柄別GMO（0.2はドル円のみ・BBO不使用）' },
  { id: 'news', label: '重要指標±30分は新規見送り' },
  { id: 'shock', label: '急変バナー中はエントリーしない' },
  { id: 'fill', label: '決済時にブローカー約定値を記録' },
  { id: 'session', label: '弱い帯は一括停止してから再開判断' },
  { id: 'journal', label: '週次でジャーナルを書き出してレビュー' },
  { id: 'backup', label: 'localStorage 成績のバックアップを取った' },
]

interface Props {
  entryBlock?: string | null
  spreadPips?: number | null
  freshness?: FreshStatus | null
  slip?: SlipStatus | null
}

/** Operator checklist — completes the desk loop beyond signals. */
export function DeskOpsPanel({
  entryBlock,
  spreadPips,
  freshness,
  slip,
}: Props) {
  return (
    <section className="desk-ops" aria-label="運用チェック">
      <h2>運用チェック</h2>
      <p className="desk-ops-lead">
        ライブはドル円ドンチャンのみ · 抜け漏れ防止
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
      {slip && slip.level !== 'ok' && (
        <p className={`desk-ops-slip slip-${slip.level}`} role="status">
          {slip.label}
        </p>
      )}
      {slip && slip.level === 'ok' && slip.samples > 0 && (
        <p className="desk-ops-slip slip-ok">{slip.label}</p>
      )}
      <p className="desk-ops-spread">
        スプレッド{' '}
        {spreadPips != null ? `${spreadPips.toFixed(2)}p` : '0.20p'}
        （GMO通常帯 · ドル円は0.2）
      </p>
      <p className="desk-ops-exit">
        ラボ出口 hold{LAB_DONCHIAN_SPEC.hold}分 · BE+{LAB_DONCHIAN_SPEC.beTrig}/+
        {LAB_DONCHIAN_SPEC.beLock} · SL{LAB_DONCHIAN_SPEC.sl}/TP
        {LAB_DONCHIAN_SPEC.tp}（ドンチャン固定）
      </p>
      <ul className="desk-ops-list">
        {CHECKS.map((c) => (
          <li key={c.id}>{c.label}</li>
        ))}
      </ul>
    </section>
  )
}
