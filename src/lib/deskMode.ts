/** Product desk vs research lab surface. */
export type DeskMode = 'desk' | 'lab'

const KEY = 'kehai-desk-mode-v1'

export function loadDeskMode(): DeskMode {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'lab' ? 'lab' : 'desk'
  } catch {
    return 'desk'
  }
}

export function saveDeskMode(mode: DeskMode): void {
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    /* ignore */
  }
}
