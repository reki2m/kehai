/**
 * Persist bounded core-evolution delta locally (synced via labCloudSync).
 */

import {
  baselineCoreDelta,
  type LabCoreDelta,
} from './labCoreEvolve'

export interface LabCoreState {
  delta: LabCoreDelta
  updatedAt: number
  reasons: string[]
}

const KEY = 'kehai-lab-core-v1'

export function defaultLabCore(): LabCoreState {
  return {
    delta: baselineCoreDelta(),
    updatedAt: 0,
    reasons: ['ロック仕様'],
  }
}

export function loadLabCore(): LabCoreState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultLabCore()
    const p = JSON.parse(raw) as Partial<LabCoreState>
    return {
      ...defaultLabCore(),
      ...p,
      delta: { ...baselineCoreDelta(), ...(p.delta ?? {}) },
    }
  } catch {
    return defaultLabCore()
  }
}

export function saveLabCore(state: LabCoreState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* ignore */
  }
}
