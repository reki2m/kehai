import {
  buildMorningChecklist,
  buildWeekendReview,
  labRitualMode,
  saveMorningAck,
  type RitualCheckItem,
} from '../lib/labRitual'
import type { LabCoreState } from '../lib/labCoreStore'
import type { LabLearnOverlay } from '../lib/labLearn'
import type { LabJournalTrade } from '../lib/labJournal'
import type { LabManualEntry } from '../lib/labManual'
import type { LabSyncMeta } from '../lib/labCloudSync'
import type { LedgerTrade } from '../lib/shadowLedger'
import { useState } from 'react'

interface Props {
  trades: LedgerTrade[]
  journal: LabJournalTrade[]
  manual: LabManualEntry[]
  learn: LabLearnOverlay
  core: LabCoreState
  syncMeta: LabSyncMeta
  liveLagSec: number | null
  nowMs: number
  onSyncNow: () => void
}

function levelJa(level: RitualCheckItem['level']): string {
  return level === 'ok' ? 'OK' : level === 'warn' ? '注意' : '要対応'
}

/** Standard lab flow: morning checklist (weekdays) or weekend one-screen review. */
export function LabRitualPanel({
  trades,
  journal,
  manual,
  learn,
  core,
  syncMeta,
  liveLagSec,
  nowMs,
  onSyncNow,
}: Props) {
  const mode = labRitualMode(nowMs)
  const [, bump] = useState(0)

  if (mode === 'weekend') {
    const review = buildWeekendReview({
      shadow: trades,
      journal,
      manual,
      learn,
      core,
      syncMeta,
      liveLagSec,
      nowMs,
    })
    const w = review.week
    return (
      <section className="lab-ritual lab-ritual-weekend" aria-label="週末ラボレビュー">
        <header className="lab-ritual-head">
          <h4>週末レビュー</h4>
          <em>
            {w.weekKey} · {w.fromDay.slice(5)}〜{w.toDay.slice(5)} JST
          </em>
        </header>
        <dl className="lab-ritual-grid">
          <div>
            <dt>影</dt>
            <dd className={w.shadow.net > 0 ? 'up' : w.shadow.net < 0 ? 'down' : ''}>
              {w.shadow.net > 0 ? '+' : ''}
              {w.shadow.net}p / {w.shadow.n}本
            </dd>
          </div>
          <div>
            <dt>約定</dt>
            <dd className={w.fill.net > 0 ? 'up' : w.fill.net < 0 ? 'down' : ''}>
              {w.fill.net > 0 ? '+' : ''}
              {w.fill.net}p / {w.fill.n}本
            </dd>
          </div>
          <div>
            <dt>影との差</dt>
            <dd className={w.gapPips > 0 ? 'up' : w.gapPips < 0 ? 'down' : ''}>
              {w.gapPips > 0 ? '+' : ''}
              {w.gapPips}p
            </dd>
          </div>
          <div>
            <dt>遅延 / 時間切れ後</dt>
            <dd>
              {w.late.n}本 {w.late.net}p · {w.afterTimeUp.n}本 {w.afterTimeUp.net}p
            </dd>
          </div>
          <div>
            <dt>スベリ / 反応</dt>
            <dd>
              {w.slip.n ? `平均 ${w.slip.avg ?? '—'}p` : '—'} ·{' '}
              {w.react.n ? `${w.react.avgSec}秒` : '—'}
            </dd>
          </div>
          <div>
            <dt>コア / 学習</dt>
            <dd>
              {review.coreSummary}
              <br />
              {review.learnSummary}
            </dd>
          </div>
        </dl>
        <ul className="lab-ritual-checks">
          {review.morning.items.map((i) => (
            <li key={i.id} className={`lvl-${i.level}`}>
              <strong>
                {i.label} · {levelJa(i.level)}
              </strong>
              <span>{i.detail}</span>
            </li>
          ))}
        </ul>
        <p className="lab-note">{review.headlines.join(' · ')}</p>
        <div className="lab-ack">
          <button type="button" onClick={onSyncNow}>
            週末同期
          </button>
        </div>
      </section>
    )
  }

  const morning = buildMorningChecklist({
    shadow: trades,
    learn,
    syncMeta,
    liveLagSec,
    nowMs,
  })

  return (
    <section className="lab-ritual lab-ritual-morning" aria-label="毎朝ラボチェック">
      <header className="lab-ritual-head">
        <h4>毎朝チェック</h4>
        <em>
          {morning.dayKey} JST · 同期 / 遅れ / 守勢 / 本日上限
          {morning.acked ? ' · 確認済' : ''}
        </em>
      </header>
      <ul className="lab-ritual-checks">
        {morning.items.map((i) => (
          <li key={i.id} className={`lvl-${i.level}`}>
            <strong>
              {i.label} · {levelJa(i.level)}
            </strong>
            <span>{i.detail}</span>
          </li>
        ))}
      </ul>
      <div className="lab-ack">
        <button type="button" onClick={onSyncNow}>
          今すぐ同期
        </button>
        <button
          type="button"
          disabled={morning.acked}
          onClick={() => {
            saveMorningAck(morning.dayKey)
            bump((n) => n + 1)
          }}
        >
          {morning.acked ? '本日確認済' : 'チェック完了'}
        </button>
      </div>
      <p className="lab-note">
        {morning.allOk
          ? '4項目OK · 通常フローで開始'
          : '注意/要対応あり · 同期と守勢を先に片付ける'}
      </p>
    </section>
  )
}
