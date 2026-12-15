import { useRef, useState } from 'react'
import {
  downloadLabCloudBundle,
  generateSyncKey,
  loadSyncKey,
  loadSyncMeta,
  maskSyncKey,
  readLabCloudFile,
  saveSyncKey,
  type LabCloudBundle,
  type LabSyncMeta,
} from '../lib/labCloudSync'

interface Props {
  busy: boolean
  status: string | null
  meta: LabSyncMeta
  onSyncNow: () => void
  onImportBundle: (b: LabCloudBundle) => void
  onExportBundle: () => LabCloudBundle
  onKeyChange: (key: string | null) => void
}

/** Compact cloud / file sync controls for lab journal+learn+core. */
export function LabCloudSyncBar({
  busy,
  status,
  meta,
  onSyncNow,
  onImportBundle,
  onExportBundle,
  onKeyChange,
}: Props) {
  const [key, setKey] = useState(() => loadSyncKey() ?? '')
  const [showKey, setShowKey] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <div className="lab-cloud" aria-label="ラボクラウド同期">
      <p className="lab-note">
        クラウド同期 · ジャーナル / 学習 / コア進化
        {meta.lastPullAt
          ? ` · 取得 ${new Date(meta.lastPullAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}`
          : ''}
        {meta.lastPushAt
          ? ` · 送信 ${new Date(meta.lastPushAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}`
          : ''}
      </p>
      <p className="lab-note">
        必須設定なし（2020-26学習はアプリ同梱）· 端末またぎだけ同期キー ·
        クラウド本線はサーバの Upstash · GMO発注はサーバのプロキシURL
      </p>
      <div className="lab-ack lab-cloud-row">
        <input
          type={showKey ? 'text' : 'password'}
          value={key}
          placeholder="同期キー（端末間で同じ鍵）"
          aria-label="同期キー"
          onChange={(e) => setKey(e.target.value.trim())}
          autoComplete="off"
        />
        <button
          type="button"
          onClick={() => {
            saveSyncKey(key || null)
            onKeyChange(key || null)
          }}
        >
          鍵を保存
        </button>
        <button
          type="button"
          onClick={() => {
            const k = generateSyncKey()
            setKey(k)
            saveSyncKey(k)
            onKeyChange(k)
            setShowKey(true)
          }}
        >
          新規キー
        </button>
        <button type="button" onClick={() => setShowKey((v) => !v)}>
          {showKey ? '隠す' : '表示'}
        </button>
      </div>
      {key ? (
        <p className="lab-note">キー {maskSyncKey(key)} · 他端末に同じキーを貼る</p>
      ) : (
        <p className="lab-note">キー未設定 · 新規キーか、他端末のキーを貼って保存</p>
      )}
      <div className="lab-ack lab-cloud-row">
        <button type="button" disabled={busy || !key} onClick={onSyncNow}>
          {busy ? '同期中…' : '今すぐ同期'}
        </button>
        <button
          type="button"
          onClick={() => downloadLabCloudBundle(onExportBundle())}
        >
          ファイル書き出し
        </button>
        <button type="button" onClick={() => fileRef.current?.click()}>
          ファイル読み込み
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(ev) => {
            const f = ev.target.files?.[0]
            ev.target.value = ''
            if (!f) return
            void readLabCloudFile(f).then((r) => {
              if (!r.ok) {
                window.alert(r.reason)
                return
              }
              onImportBundle(r.data)
            })
          }}
        />
      </div>
      {status && <p className="lab-note">{status}</p>}
      {meta.lastError && (
        <p className="lab-note down">前回エラー: {meta.lastError}</p>
      )}
      <p className="lab-note">
        クラウドには Vercel の UPSTASH_REDIS_REST_URL / TOKEN が必要。未設定時はファイル同期で端末間を引き継げます。
      </p>
    </div>
  )
}

export function initialSyncMeta(): LabSyncMeta {
  return loadSyncMeta()
}
