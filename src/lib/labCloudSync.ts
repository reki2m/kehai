/**
 * Cross-device lab state sync: journal + learn overlay + core evolution.
 *
 * Cloud: PUT/GET /api/lab-sync (or VITE_LAB_SYNC_URL) with a personal sync key.
 * Fallback: download / import JSON when Redis is not configured on the host.
 */

import type { LabCoreDelta } from './labCoreEvolve'
import type { LabJournalTrade } from './labJournal'
import type { LabLearnOverlay } from './labLearn'
import { defaultLabLearn } from './labLearn'
import {
  defaultLabCore,
  type LabCoreState,
} from './labCoreStore'

export const LAB_CLOUD_KIND = 'lab-cloud-v1' as const

export interface LabCloudBundle {
  app: 'kehai'
  kind: typeof LAB_CLOUD_KIND
  version: 1
  updatedAt: number
  journal: LabJournalTrade[]
  learn: LabLearnOverlay
  core: LabCoreState
}

const SYNC_KEY_LS = 'kehai-lab-sync-key'
const SYNC_META_LS = 'kehai-lab-sync-meta'
const MAX_JOURNAL = 2000

export interface LabSyncMeta {
  lastPushAt: number | null
  lastPullAt: number | null
  lastError: string | null
  auto: boolean
}

export function buildLabCloudBundle(input: {
  journal: readonly LabJournalTrade[]
  learn: LabLearnOverlay
  core: LabCoreState
  at?: number
}): LabCloudBundle {
  return {
    app: 'kehai',
    kind: LAB_CLOUD_KIND,
    version: 1,
    updatedAt: input.at ?? Date.now(),
    journal: input.journal.slice(-MAX_JOURNAL),
    learn: input.learn,
    core: input.core,
  }
}

export function parseLabCloudBundle(raw: unknown):
  | { ok: true; data: LabCloudBundle }
  | { ok: false; reason: string } {
  if (typeof raw !== 'object' || raw == null) {
    return { ok: false, reason: '無効な同期データ' }
  }
  const o = raw as Partial<LabCloudBundle>
  if (o.app !== 'kehai' || o.kind !== LAB_CLOUD_KIND) {
    return { ok: false, reason: 'kehaiラボ同期ファイルではありません' }
  }
  if (!Array.isArray(o.journal)) {
    return { ok: false, reason: 'journalがありません' }
  }
  if (!o.learn || typeof o.learn !== 'object') {
    return { ok: false, reason: 'learnがありません' }
  }
  const core =
    o.core && typeof o.core === 'object'
      ? {
          ...defaultLabCore(),
          ...o.core,
          delta: {
            ...defaultLabCore().delta,
            ...(o.core.delta as Partial<LabCoreDelta> | undefined),
          },
        }
      : defaultLabCore()
  return {
    ok: true,
    data: {
      app: 'kehai',
      kind: LAB_CLOUD_KIND,
      version: 1,
      updatedAt: typeof o.updatedAt === 'number' ? o.updatedAt : Date.now(),
      journal: o.journal as LabJournalTrade[],
      learn: { ...defaultLabLearn(), ...o.learn },
      core,
    },
  }
}

function journalRank(t: LabJournalTrade): number {
  if (t.status === 'closed' && t.exitTime != null) return t.exitTime
  return t.entryTime
}

/** Union by id; prefer closed / newer exit. */
export function mergeLabJournals(
  local: readonly LabJournalTrade[],
  remote: readonly LabJournalTrade[],
): LabJournalTrade[] {
  const map = new Map<string, LabJournalTrade>()
  for (const t of local) map.set(t.id, t)
  for (const t of remote) {
    const prev = map.get(t.id)
    if (!prev) {
      map.set(t.id, t)
      continue
    }
    if (prev.status === 'open' && t.status === 'closed') {
      map.set(t.id, t)
      continue
    }
    if (prev.status === 'closed' && t.status === 'open') continue
    if (journalRank(t) >= journalRank(prev)) map.set(t.id, t)
  }
  return [...map.values()]
    .sort((a, b) => a.entryTime - b.entryTime)
    .slice(-MAX_JOURNAL)
}

export function mergeLabLearn(
  local: LabLearnOverlay,
  remote: LabLearnOverlay,
): LabLearnOverlay {
  if ((remote.updatedAt ?? 0) >= (local.updatedAt ?? 0)) {
    return { ...defaultLabLearn(), ...remote }
  }
  return local
}

export function mergeLabCore(
  local: LabCoreState,
  remote: LabCoreState,
): LabCoreState {
  if ((remote.updatedAt ?? 0) >= (local.updatedAt ?? 0)) {
    return {
      ...defaultLabCore(),
      ...remote,
      delta: { ...defaultLabCore().delta, ...remote.delta },
    }
  }
  return local
}

export function mergeLabCloudBundle(
  local: LabCloudBundle,
  remote: LabCloudBundle,
): LabCloudBundle {
  return {
    app: 'kehai',
    kind: LAB_CLOUD_KIND,
    version: 1,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt, Date.now()),
    journal: mergeLabJournals(local.journal, remote.journal),
    learn: mergeLabLearn(local.learn, remote.learn),
    core: mergeLabCore(local.core, remote.core),
  }
}

export function loadSyncKey(): string | null {
  try {
    return localStorage.getItem(SYNC_KEY_LS)
  } catch {
    return null
  }
}

export function saveSyncKey(key: string | null): void {
  try {
    if (!key) localStorage.removeItem(SYNC_KEY_LS)
    else localStorage.setItem(SYNC_KEY_LS, key)
  } catch {
    /* ignore */
  }
}

/** Create a new personal sync key (share across your devices only). */
export function generateSyncKey(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  let s = ''
  for (const b of bytes) s += b.toString(16).padStart(2, '0')
  return `lab_${s}`
}

export function maskSyncKey(key: string): string {
  if (key.length < 8) return '****'
  return `${key.slice(0, 4)}…${key.slice(-4)}`
}

export function loadSyncMeta(): LabSyncMeta {
  try {
    const raw = localStorage.getItem(SYNC_META_LS)
    if (!raw) {
      return { lastPushAt: null, lastPullAt: null, lastError: null, auto: true }
    }
    return {
      lastPushAt: null,
      lastPullAt: null,
      lastError: null,
      auto: true,
      ...(JSON.parse(raw) as Partial<LabSyncMeta>),
    }
  } catch {
    return { lastPushAt: null, lastPullAt: null, lastError: null, auto: true }
  }
}

export function saveSyncMeta(meta: LabSyncMeta): void {
  try {
    localStorage.setItem(SYNC_META_LS, JSON.stringify(meta))
  } catch {
    /* ignore */
  }
}

function syncEndpoint(): string {
  const custom =
    typeof import.meta !== 'undefined'
      ? (import.meta.env.VITE_LAB_SYNC_URL as string | undefined)
      : undefined
  if (custom && custom.trim()) return custom.replace(/\/$/, '')
  return '/api/lab-sync'
}

export type LabSyncResult =
  | { ok: true; bundle: LabCloudBundle; source: 'cloud' | 'empty' }
  | { ok: false; reason: string; status?: number }

export async function pullLabCloud(syncKey: string): Promise<LabSyncResult> {
  try {
    const res = await fetch(syncEndpoint(), {
      method: 'GET',
      headers: { Authorization: `Bearer ${syncKey}` },
    })
    if (res.status === 404) {
      return { ok: true, bundle: emptyBundle(), source: 'empty' }
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: string
      } | null
      return {
        ok: false,
        reason: body?.error ?? `同期取得失敗 (${res.status})`,
        status: res.status,
      }
    }
    const json: unknown = await res.json()
    const parsed = parseLabCloudBundle(json)
    if (!parsed.ok) return { ok: false, reason: parsed.reason }
    return { ok: true, bundle: parsed.data, source: 'cloud' }
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : 'ネットワークエラー',
    }
  }
}

export async function pushLabCloud(
  syncKey: string,
  bundle: LabCloudBundle,
): Promise<LabSyncResult> {
  try {
    const res = await fetch(syncEndpoint(), {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${syncKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bundle),
    })
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: string
      } | null
      return {
        ok: false,
        reason: body?.error ?? `同期保存失敗 (${res.status})`,
        status: res.status,
      }
    }
    return { ok: true, bundle, source: 'cloud' }
  } catch (e) {
    return {
      ok: false,
      reason: e instanceof Error ? e.message : 'ネットワークエラー',
    }
  }
}

/** Pull remote, merge with local, push merged (multi-device safe). */
export async function syncLabCloudRoundTrip(input: {
  syncKey: string
  local: LabCloudBundle
}): Promise<
  | { ok: true; merged: LabCloudBundle }
  | { ok: false; reason: string; status?: number }
> {
  const pulled = await pullLabCloud(input.syncKey)
  if (!pulled.ok) return pulled
  const merged =
    pulled.source === 'empty'
      ? input.local
      : mergeLabCloudBundle(input.local, pulled.bundle)
  const pushed = await pushLabCloud(input.syncKey, {
    ...merged,
    updatedAt: Date.now(),
  })
  if (!pushed.ok) return pushed
  return { ok: true, merged }
}

function emptyBundle(): LabCloudBundle {
  return buildLabCloudBundle({
    journal: [],
    learn: defaultLabLearn(),
    core: defaultLabCore(),
    at: 0,
  })
}

export function downloadLabCloudBundle(bundle: LabCloudBundle): void {
  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `kehai-lab-sync-${new Date(bundle.updatedAt).toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export async function readLabCloudFile(
  file: File,
): Promise<
  { ok: true; data: LabCloudBundle } | { ok: false; reason: string }
> {
  try {
    const text = await file.text()
    return parseLabCloudBundle(JSON.parse(text) as unknown)
  } catch {
    return { ok: false, reason: 'ファイルを読めません' }
  }
}
