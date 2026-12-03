import type { EntryBoardModel, BoardChip, BoardLevels } from '../lib/entryBoard'
import type { PairId } from '../lib/pairs'

interface Props {
  model: EntryBoardModel
  autoRecord: boolean
  onToggleAuto: () => void
  onSelectPair: (id: PairId) => void
  onEntry: () => void
  onExit: () => void
  onCancel: () => void
}

const SHORT_LABEL: Partial<Record<PairId, string>> = {
  USDJPY: 'ドル円',
  EURJPY: 'ユロ円',
  EURUSD: 'ユロドル',
  AUDJPY: '豪ドル円',
  GBPJPY: 'ポンド円',
}

function px(n: number | null | undefined, digits: number): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return n.toFixed(digits)
}

function signed(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '±—p'
  const r = Math.round(n * 10) / 10
  return `${r > 0 ? '+' : r < 0 ? '' : '±'}${r.toFixed(1)}p`
}

function tone(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n === 0) return ''
  return n > 0 ? 'up' : 'down'
}

function LevelGrid({ levels }: { levels: BoardLevels }) {
  return (
    <dl className="eb-levels">
      <div>
        <dt>建値</dt>
        <dd>{px(levels.entry, levels.digits)}</dd>
      </div>
      <div className="stop">
        <dt>損切</dt>
        <dd>
          {px(levels.sl, levels.digits)}
          <em>−{levels.slPips}p</em>
        </dd>
      </div>
      <div className="take">
        <dt>利確</dt>
        <dd>
          {px(levels.tp, levels.digits)}
          <em>+{levels.tpPips}p</em>
        </dd>
      </div>
    </dl>
  )
}

function Chip({
  chip,
  onSelect,
}: {
  chip: BoardChip
  onSelect: (id: PairId) => void
}) {
  const cls = [
    'eb-chip',
    `ph-${chip.phase.toLowerCase()}`,
    chip.side ? `side-${chip.side.toLowerCase()}` : '',
    chip.isActive ? 'is-active' : '',
    chip.isOpen ? 'is-open' : '',
    chip.dismissed ? 'is-dismissed' : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <button
      type="button"
      className={cls}
      onClick={() => onSelect(chip.pairId)}
      title={`${chip.label} をチャートで確認`}
      style={{ ['--pct' as string]: `${chip.pct}%` }}
    >
      <span className="eb-chip-lamp" aria-hidden />
      <span className="eb-chip-name" title={chip.label}>
        {SHORT_LABEL[chip.pairId] ?? chip.label}
        {chip.side && chip.phase !== 'WAIT' && (
          <em>{chip.side === 'BUY' ? '↑' : '↓'}</em>
        )}
      </span>
      <span className="eb-chip-val">
        {chip.isOpen ? '参加中' : chip.valueText}
      </span>
    </button>
  )
}

/** 自立トレーダー: 現在のエントリーサイン（待機→READY→GO→参加中）. */
export function EntryBoard({
  model: m,
  autoRecord,
  onToggleAuto,
  onSelectPair,
  onEntry,
  onExit,
  onCancel,
}: Props) {
  const sideCls = m.side ? `side-${m.side.toLowerCase()}` : ''
  const levels = m.levels

  return (
    <section
      className={`entry-board ph-${m.phase.toLowerCase()} ${sideCls}`}
      aria-label="現在のエントリーサイン"
      aria-live="polite"
    >
      <header className="eb-head">
        <span className="eb-lamp" aria-hidden />
        <strong className="eb-headline">{m.headline}</strong>
        {m.grade && <em className="eb-grade">{m.grade}</em>}
        {m.sessionLabel && !m.sessionLabel.includes('24時間') && (
          <span className="eb-sess">{m.sessionLabel}</span>
        )}
        <button
          type="button"
          className={`eb-auto${autoRecord ? ' on' : ''}`}
          onClick={onToggleAuto}
          title="GOが出たら自動でエントリー記録（取り消し可）。OFFなら下のボタンで記録"
        >
          自動記録 {autoRecord ? 'ON' : 'OFF'}
        </button>
      </header>

      {m.phase === 'HOLD' && (
        <div className="eb-body">
          <div className={`eb-big ${tone(m.pipsNow)}`}>
            <span className="eb-big-num">{signed(m.pipsNow)}</span>
            <span className="eb-big-sub">
              含み{m.beArmed ? ' · 建値ロック済' : ''}
            </span>
          </div>
          {levels && <LevelGrid levels={levels} />}
          <p className="eb-note">
            保有 {m.heldMin ?? 0}分 / 最大{m.maxHoldMin ?? '—'}分 · {m.detail}
          </p>
        </div>
      )}

      {m.phase === 'GO' && (
        <div className="eb-body">
          <div className={`eb-big ${tone(m.pipsNow)}`}>
            <span className="eb-big-num">{signed(m.pipsNow)}</span>
            <span className="eb-big-sub">サイン価格からのズレ</span>
          </div>
          {levels && <LevelGrid levels={levels} />}
          {m.otherGo > 0 && (
            <p className="eb-note">他にGO {m.otherGo}銘柄（連動は1本だけ）</p>
          )}
          {m.blocked ? (
            <p className="eb-blocked">見送り中 · {m.blocked}</p>
          ) : autoRecord && m.autoEligible ? (
            <p className="eb-note">自動記録で参加します</p>
          ) : autoRecord ? (
            <p className="eb-note">学習で推奨下げ · 自動記録せず手動のみ</p>
          ) : null}
        </div>
      )}

      {m.phase === 'READY' && (
        <div className="eb-body">
          <div className="eb-big">
            <span className="eb-big-num">
              {m.readyPips != null ? `残り${m.readyPips.toFixed(1)}p` : 'READY'}
            </span>
            <span className="eb-big-sub">UTトレイルまで · 進捗{Math.round(m.progressPct ?? 0)}%</span>
          </div>
          {levels && levels.entry != null && <LevelGrid levels={levels} />}
          {m.missing.length > 0 && (
            <p className="eb-note">あと: {m.missing.join(' · ')}</p>
          )}
          {m.blocked && <p className="eb-blocked">いまは見送り · {m.blocked}</p>}
        </div>
      )}

      {m.phase === 'WAIT' && (
        <div className="eb-body">
          <div className="eb-big">
            <span className="eb-big-num">
              {m.progressPct != null ? `${Math.round(m.progressPct)}%` : '—'}
            </span>
            <span className="eb-big-sub">
              {m.label ?? '—'} {m.side ?? ''} · ATR{' '}
              {m.atrPips != null ? m.atrPips.toFixed(1) : '—'}p
            </span>
          </div>
          <div className="eb-bar" aria-hidden>
            <i style={{ width: `${Math.min(100, m.progressPct ?? 0)}%` }} />
          </div>
          {m.missing.length > 0 && (
            <p className="eb-note">あと: {m.missing.join(' · ')}</p>
          )}
          {m.blocked && <p className="eb-blocked">新規停止 · {m.blocked}</p>}
        </div>
      )}

      <ul className="eb-chips" aria-label="5銘柄の状態">
        {m.chips.map((c) => (
          <li key={c.pairId}>
            <Chip chip={c} onSelect={onSelectPair} />
          </li>
        ))}
      </ul>

      {(m.phase === 'HOLD' ||
        (m.phase === 'GO' && (!autoRecord || !!m.blocked || !m.autoEligible))) && (
        <div className="eb-actions" role="group" aria-label="エントリー・決済・取消">
          {m.phase === 'GO' && (
            <button
              type="button"
              className="eb-btn entry"
              disabled={!m.canEntry}
              onClick={onEntry}
            >
              エントリー
            </button>
          )}
          {m.phase === 'HOLD' && (
            <button type="button" className="eb-btn exit" onClick={onExit}>
              決済
            </button>
          )}
          <button type="button" className="eb-btn cancel" onClick={onCancel}>
            取り消し
          </button>
        </div>
      )}
    </section>
  )
}
