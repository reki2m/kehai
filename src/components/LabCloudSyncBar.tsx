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

/** Local-first journal/learn/core backup. Cloud Upstash is optional. */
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
  const [showCloud, setShowCloud] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <div className="lab-cloud" aria-label="ラボバックアップ">
      <p className="lab-note">
        ローカル運用でOK · バックアップはファイル書き出しが本線（Upstashクラウドは任意）·
        2020-26学習priorはリポジトリ同梱
      </p>
      <div className="lab-ack lab-cloud-row">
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
        <button type="button" onClick={() => setShowCloud((v) => !v)}>
          {showCloud ? 'クラウド設定を隠す' : 'クラウド同期（任意）'}
        </button>
      </div>
      {showCloud && (
        <>
          <p className="lab-note">
            端末またぎのクラウド本線は Vercel の Upstash が必要。無くてもファイルで十分。
            {meta.lastPullAt
              ? ` · 取得 ${new Date(meta.lastPullAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}`
              : ''}
            {meta.lastPushAt
              ? ` · 送信 ${new Date(meta.lastPushAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}`
              : ''}
          </p>
          <div className="lab-ack lab-cloud-row">
            <input
              type={showKey ? 'text' : 'password'}
              value={key}
              placeholder="同期キー（任意）"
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
            <button type="button" disabled={busy || !key} onClick={onSyncNow}>
              {busy ? '同期中…' : '今すぐ同期'}
            </button>
          </div>
          {key ? (
            <p className="lab-note">
              キー {maskSyncKey(key)} · Upstash未設定なら同期は失敗し、ファイルを使ってください
            </p>
          ) : (
            <p className="lab-note">キー未設定 · クラウドを使うときだけ発行</p>
          )}
        </>
      )}
      {status && <p className="lab-note">{status}</p>}
      {meta.lastError && showCloud && (
        <p className="lab-note down">前回クラウドエラー: {meta.lastError}</p>
      )}
    </div>
  )
}

export function initialSyncMeta(): LabSyncMeta {
  return loadSyncMeta()
}
