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
 * GMO board + confirm-required market order via server proxy.
 * Auto-order is hard-off.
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

  return (
    <div className="lab-broker" aria-label="GMOプロキシ発注">
      <p className="lab-note">
        GMOプロキシ · 自動発注 {LAB_AUTO_ORDER ? 'ON' : 'オフ固定'} ·
        APIキーはサーバのみ
      </p>
      <p className="lab-note">
        気配{' '}
        {board?.source === 'proxy'
          ? `Bid ${px(board.bid)} / Ask ${px(board.ask)}（${board.spreadPips}p）`
          : board?.message ?? '未接続'}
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
