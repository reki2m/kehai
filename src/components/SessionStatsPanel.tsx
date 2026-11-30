import type { FxSession } from '../lib/apex'
import { getPair, type PairId } from '../lib/pairs'
import {
  summarizeByPair,
  summarizeBySession,
  totals,
  type SessionStatsState,
} from '../lib/sessionStats'

interface Props {
  stats: SessionStatsState
  rangeDays: 7 | 14 | 0
  onRange: (d: 7 | 14 | 0) => void
  onToggleSession: (s: FxSession) => void
  onDisableWeak?: () => void
  onEnableAll?: () => void
  onClear: () => void
  onExportCsv?: () => void
  slipInput: string
  onSlipInput: (v: string) => void
  actualEntry: string
  onActualEntry: (v: string) => void
  actualExit: string
  onActualExit: (v: string) => void
  onClose: (kind: 'TP' | 'SL' | 'OTHER') => void
  otherPnl: string
  onOtherPnl: (v: string) => void
  /** Nest inside 本日の成績 — drop outer card chrome. */
  embedded?: boolean
}

export function SessionStatsPanel({
  stats,
  rangeDays,
  onRange,
  onToggleSession,
  onDisableWeak,
  onEnableAll,
  onClear,
  onExportCsv,
  slipInput,
  onSlipInput,
  actualEntry,
  onActualEntry,
  actualExit,
  onActualExit,
  onClose,
  otherPnl,
  onOtherPnl,
  embedded = false,
}: Props) {
  const since = rangeDays ? Date.now() - rangeDays * 86400_000 : undefined
  const rows = summarizeBySession(stats, since)
  const pairRows = summarizeByPair(stats, since, (id) => {
    try {
      return getPair(id as PairId).label
    } catch {
      return id
    }
  })
  const all = totals(rows)
  const weak = rows.filter((r) => r.weak && !r.disabled)
  const anyDisabled = rows.some((r) => r.disabled)

  return (
    <section
      className={`session-stats${embedded ? ' session-stats-embedded' : ''}`}
      aria-label="セッション別成績"
    >
      <div className="session-stats-head">
        <h2>Session Score</h2>
        <p className="session-stats-lead">
          帯ごとの pips / 勝率 / 平均ズレ · 弱い帯は切る
        </p>
      </div>

      <div className="session-range" role="group" aria-label="期間">
        <button
          type="button"
          className={rangeDays === 7 ? 'active' : ''}
          onClick={() => onRange(7)}
        >
          今週
        </button>
        <button
          type="button"
          className={rangeDays === 14 ? 'active' : ''}
          onClick={() => onRange(14)}
        >
          直近2週
        </button>
        <button
          type="button"
          className={rangeDays === 0 ? 'active' : ''}
          onClick={() => onRange(0)}
        >
          全期間
        </button>
      </div>

      <div className="session-total">
        <span>
          合計 {all.netPips >= 0 ? '+' : ''}
          {all.netPips.toFixed(1)}p
        </span>
        <span>勝率 {all.winRate.toFixed(0)}%</span>
        <span>平均ズレ {all.avgSlip.toFixed(2)}p</span>
        <span>{all.trades}本</span>
      </div>

      <ul className="session-rows">
        {rows.map((r) => (
          <li
            key={r.session}
            className={`session-row ${r.disabled ? 'off' : ''} ${r.weak ? 'weak' : ''}`}
          >
            <div className="session-row-top">
              <strong>{r.label}</strong>
              <button
                type="button"
                className="session-toggle"
                onClick={() => onToggleSession(r.session)}
              >
                {r.disabled ? '再開' : '停止'}
              </button>
            </div>
            <div className="session-metrics">
              <span className={r.netPips >= 0 ? 'up' : 'down'}>
                {r.netPips >= 0 ? '+' : ''}
                {r.netPips.toFixed(1)}p
              </span>
              <span>勝率 {r.trades ? r.winRate.toFixed(0) : '—'}%</span>
              <span>ズレ {r.trades ? r.avgSlip.toFixed(2) : '—'}p</span>
              <span>{r.trades}本</span>
            </div>
            {r.weak && !r.disabled && (
              <p className="session-hint">弱い帯の候補（停止を検討）</p>
            )}
            {r.disabled && <p className="session-hint">サイン対象外</p>}
          </li>
        ))}
      </ul>

      {pairRows.length > 0 && (
        <>
          <p className="session-stats-lead">銘柄別（選択エントリーの集計）</p>
          <ul className="session-rows" aria-label="銘柄別成績">
            {pairRows.map((r) => (
              <li
                key={r.pairId}
                className={`session-row ${r.weak ? 'weak' : ''}`}
              >
                <div className="session-row-top">
                  <strong>{r.label}</strong>
                  <span className="session-toggle" aria-hidden>
                    {r.pairId}
                  </span>
                </div>
                <div className="session-metrics">
                  <span className={r.netPips >= 0 ? 'up' : 'down'}>
                    {r.netPips >= 0 ? '+' : ''}
                    {r.netPips.toFixed(1)}p
                  </span>
                  <span>勝率 {r.trades ? r.winRate.toFixed(0) : '—'}%</span>
                  <span>ズレ {r.trades ? r.avgSlip.toFixed(2) : '—'}p</span>
                  <span>{r.trades}本</span>
                </div>
                {r.weak && (
                  <p className="session-hint">弱い銘柄 · 学習が推奨下げ</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {(weak.length > 0 || anyDisabled) && (
        <div className="session-advice-box">
          {weak.length > 0 && (
            <p className="session-advice">
              推奨: {weak.map((w) => w.label).join('・')}{' '}
              を一時停止して全体の負けを削る
            </p>
          )}
          <div className="session-bulk">
            {onDisableWeak && weak.length > 0 && (
              <button type="button" className="session-bulk-btn" onClick={onDisableWeak}>
                弱い帯を一括停止（{weak.length}）
              </button>
            )}
            {onEnableAll && anyDisabled && (
              <button type="button" className="session-bulk-btn" onClick={onEnableAll}>
                停止中をすべて再開
              </button>
            )}
          </div>
        </div>
      )}

      {stats.open && (
        <div className="session-close-box">
          <p className="session-close-title">
            建玉中 {stats.open.side} · 建値 {stats.open.expectedEntry}
          </p>
          <p className="session-levels-line">
            利確目安 +{stats.open.tpPips ?? 24}p · ロスカット −
            {stats.open.slPips ?? 12}p（+12pで建値+2ロック）
          </p>
          <label className="session-field">
            <span>ブローカー約定エントリー</span>
            <input
              type="number"
              step={0.001}
              value={actualEntry}
              onChange={(e) => onActualEntry(e.target.value)}
              placeholder="例 154.325"
            />
          </label>
          <label className="session-field">
            <span>ブローカー約定決済</span>
            <input
              type="number"
              step={0.001}
              value={actualExit}
              onChange={(e) => onActualExit(e.target.value)}
              placeholder="例 154.401"
            />
          </label>
          <label className="session-field">
            <span>約定ズレ (pips · 空欄なら自動計算)</span>
            <input
              type="number"
              min={0}
              max={5}
              step={0.05}
              value={slipInput}
              onChange={(e) => onSlipInput(e.target.value)}
              placeholder="0.2"
            />
          </label>
          <div className="session-close-btns">
            <button type="button" onClick={() => onClose('TP')}>
              利確 TP +{stats.open.tpPips ?? 24}
            </button>
            <button type="button" onClick={() => onClose('SL')}>
              ロスカット SL −{stats.open.slPips ?? 12}
            </button>
          </div>
          <label className="session-field">
            <span>その他決済 (pips · 約定値があれば自動)</span>
            <input
              type="number"
              step={0.1}
              value={otherPnl}
              onChange={(e) => onOtherPnl(e.target.value)}
              placeholder="例 +3.5 / -2"
            />
          </label>
          <button
            type="button"
            className="session-other-btn"
            onClick={() => onClose('OTHER')}
          >
            その他で記録
          </button>
        </div>
      )}

      <div className="session-foot">
        {onExportCsv && (
          <button type="button" className="session-clear" onClick={onExportCsv}>
            成績CSV
          </button>
        )}
        <button type="button" className="session-clear" onClick={onClear}>
          成績をリセット
        </button>
      </div>
    </section>
  )
}
