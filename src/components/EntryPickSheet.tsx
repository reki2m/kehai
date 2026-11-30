import type { EntryPickModel, EntryPickOption } from '../lib/entryPick'
import { getPair } from '../lib/pairs'

interface Props {
  open: boolean
  model: EntryPickModel
  busy?: boolean
  onClose: () => void
  onPick: (opt: EntryPickOption) => void
}

function fmtPx(pairId: string, n: number | null): string {
  if (n == null || !Number.isFinite(n)) return '—'
  try {
    return n.toFixed(getPair(pairId as Parameters<typeof getPair>[0]).digits)
  } catch {
    return String(n)
  }
}

/** Modal: pick which desk GO you actually filled (linked = choose one). */
export function EntryPickSheet({
  open,
  model,
  busy,
  onClose,
  onPick,
}: Props) {
  if (!open) return null
  const { options, linkedGroups, pace } = model

  return (
    <div className="entry-pick-backdrop" role="presentation" onClick={onClose}>
      <div
        className="entry-pick-sheet"
        role="dialog"
        aria-label="エントリー銘柄を選択"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="entry-pick-head">
          <h2>どれをエントリーした？</h2>
          <p>{pace.hint}</p>
          <button type="button" className="entry-pick-x" onClick={onClose}>
            閉じる
          </button>
        </header>

        {linkedGroups.length > 0 && (
          <ul className="entry-pick-linked" aria-label="連動GO">
            {linkedGroups.map((g) => (
              <li key={`${g.clusterId}-${g.side}`}>
                {g.label} · {g.side} · {g.pairIds.join(' / ')} →{' '}
                <strong>1本だけ</strong>
              </li>
            ))}
          </ul>
        )}

        {options.length === 0 ? (
          <p className="entry-pick-empty">GO中の銘柄がありません</p>
        ) : (
          <ul className="entry-pick-list">
            {options.map((o) => (
              <li key={o.key}>
                <button
                  type="button"
                  className={`entry-pick-row${o.recommended ? ' is-best' : ''}${o.softAvoid ? ' is-soft' : ''}`}
                  disabled={busy}
                  onClick={() => onPick(o)}
                >
                  <span className="entry-pick-name">
                    {o.label}
                    {o.recommended && <em>推奨</em>}
                    {o.isActive && <em className="on">表示中</em>}
                    {o.softAvoid && <em className="soft">学習↓</em>}
                  </span>
                  <span className={`entry-pick-side ${o.side.toLowerCase()}`}>
                    {o.side}
                  </span>
                  <span className="entry-pick-meta">
                    建値 {fmtPx(o.pairId, o.expectedEntry)} · 利確{' '}
                    {fmtPx(o.pairId, o.takeProfitPrice)}(+{o.tpPips}p) · 損切{' '}
                    {fmtPx(o.pairId, o.stopPrice)}(−{o.slPips}p) · {o.grade}
                    {o.linkedCount > 1 ? ` · 連動${o.linkedCount}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
