import { useEffect, useState } from 'react'
import type { DonchianSide } from '../lib/labDonchian'
import {
  LAB_AUTO_ORDER,
  buildLabOrderTicket,
  fetchLabGmoBoard,
  formatOrderConfirmSummary,
  placeLabGmoOrder,
  type LabBrokerBoard,
} from '../lib/labBroker'

interface Props {
  side: DonchianSide
  refPrice: number
  stop: number
  target: number
  signalTime: number
  /** Called after a successful confirmed order (optional fill). */
  onFilled?: (fillPrice: number | null) => void
}

function px(n: number): string {
  return Number.isFinite(n) && n > 0 ? n.toFixed(3) : '—'
}

/**
 * Optional GMO board + confirm-required market order via server proxy.
 * Without proxy env, stays as manual-trade guidance (not an error).
 */
export function LabBrokerBox({
  side,
  refPrice,
  stop,
  target,
  signalTime,
  onFilled,
}: Props) {
  const [board, setBoard] = useState<LabBrokerBoard | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function pull() {
      const b = await fetchLabGmoBoard('USDJPY')
      if (!cancelled) setBoard(b)
    }
    void pull()
    const id = window.setInterval(() => void pull(), 5_000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [])

  const ticket = buildLabOrderTicket({
    side,
    refPrice,
    stop,
    target,
    signalTime,
  })
  const connected = board?.source === 'proxy'

  if (!connected) {
    return (
      <div className="lab-broker" aria-label="GMO手動ガイド">
        <p className="lab-note">
          GMOアプリ発注は未接続（任意・無くてOK）· 手動でGMO成行 → 「入った」で記録
        </p>
        <p className="lab-note">
          目安 損切 {px(stop)} · 利確 {px(target)} · 自動発注オフ固定
        </p>
        {!expanded ? (
          <div className="lab-ack">
            <button type="button" onClick={() => setExpanded(true)}>
              プロキシ発注について
            </button>
          </div>
        ) : (
          <p className="lab-note">
            {board?.message ??
              '使うときだけ Vercel に GMO_BROKER_PROXY_URL を足せば接続できます。今は手動で十分です。'}
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="lab-broker" aria-label="GMOプロキシ発注">
      <p className="lab-note">
        GMOプロキシ接続中 · 自動発注 {LAB_AUTO_ORDER ? 'ON' : 'オフ固定'} ·
        APIキーはサーバのみ
      </p>
      <p className="lab-note">
        気配 Bid {px(board.bid)} / Ask {px(board.ask)}（{board.spreadPips}p）
      </p>
      {!confirmOpen ? (
        <div className="lab-ack">
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmOpen(true)}
          >
            発注確認へ
          </button>
        </div>
      ) : (
        <div className="lab-broker-confirm" role="dialog" aria-modal="true">
          <pre className="lab-note">{formatOrderConfirmSummary(ticket)}</pre>
          <div className="lab-ack">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirmOpen(false)
                setStatus('キャンセルしました')
              }}
            >
              戻る
            </button>
            <button
              type="button"
              className="lab-broker-go"
              disabled={busy}
              onClick={() => {
                void (async () => {
                  setBusy(true)
                  setStatus('発注中…')
                  const r = await placeLabGmoOrder({
                    ...ticket,
                    confirmedByUser: true,
                  })
                  setBusy(false)
                  setConfirmOpen(false)
                  if (!r.ok) {
                    setStatus(r.reason)
                    return
                  }
                  setStatus(`${r.message} · ID ${r.brokerOrderId}`)
                  onFilled?.(r.fillPrice)
                })()
              }}
            >
              確認して発注
            </button>
          </div>
        </div>
      )}
      {status && <p className="lab-note">{status}</p>}
    </div>
  )
}
