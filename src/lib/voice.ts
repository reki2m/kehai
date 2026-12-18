/** Browser TTS + entry beep for KEHAI — 日本語ボイス優先・優先度キュー対応. */

import { translateHeadline } from './jaHeadline'
import { isMarketVoiceHeadline, type CalendarEvent } from './newsFeed'
import {
  buildNewsSpeechBriefSync,
  type NewsSpeechBrief,
} from './newsSpeechBrief'

let unlocked = false
let rateVoiceOn = true
let entrySoundOn = true
let newsVoiceOn = true
let shockAlertOn = true
/** 0〜1。読み上げ・効果音の共通音量 */
let voiceVolume = 0.85
let cachedJaVoice: SpeechSynthesisVoice | null | undefined

const VOLUME_KEY = 'kehai.voiceVolume'

function loadStoredVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY)
    if (raw == null) return 0.85
    const n = Number(raw)
    if (!Number.isFinite(n)) return 0.85
    return Math.min(1, Math.max(0, n))
  } catch {
    return 0.85
  }
}

voiceVolume = typeof localStorage !== 'undefined' ? loadStoredVolume() : 0.85

type Priority = 0 | 1 | 2 | 3 // 0=critical(entry) 1=alert 2=news 3=rate
/** One cadence for every line — matches レート読み上げ. Priority only orders the queue. */
const UTTER_RATE = 1.15
const UTTER_PITCH = 1

interface QueueItem {
  text: string
  priority: Priority
  force: boolean
}

const queue: QueueItem[] = []
let speaking = false
/** Priority of the utterance currently being spoken (if any). */
let speakingPriority: Priority | null = null
let voicesReady = false
/** Manual 「まとめ」 session — second click stops. */
let briefActive = false
let utterWatchdog: number | null = null
/** Chrome GC's utterances mid-speech unless strongly referenced. */
let activeUtterance: SpeechSynthesisUtterance | null = null
const utterKeepAlive: SpeechSynthesisUtterance[] = []
let resumeKeepAliveId: number | null = null
/**
 * Bumped on every hard cancel so a cancelled utterance's onend/onerror
 * cannot start a second parallel voice (Chrome double-speak).
 */
let utterGen = 0
let drainTimer: number | null = null
/** Shared WebAudio graph so the volume slider controls every beep/alarm. */
let audioCtx: AudioContext | null = null
let masterGain: GainNode | null = null
let volumePreviewTimer: number | null = null

export function isVoiceUnlocked() {
  return unlocked
}

export function getVoicePrefs() {
  return {
    rateVoiceOn,
    entrySoundOn,
    newsVoiceOn,
    shockAlertOn,
    voiceVolume,
    unlocked,
  }
}

export function setRateVoiceOn(v: boolean) {
  rateVoiceOn = v
}

export function setEntrySoundOn(v: boolean) {
  entrySoundOn = v
}

export function setNewsVoiceOn(v: boolean) {
  newsVoiceOn = v
}

export function setShockAlertOn(v: boolean) {
  shockAlertOn = v
}

export function isShockAlertOn() {
  return shockAlertOn
}

export function getVoiceVolume() {
  return voiceVolume
}

/** Perceptual master level — low slider values must feel quieter. */
function masterVolumeValue(): number {
  if (voiceVolume <= 0) return 0
  return Math.pow(voiceVolume, 1.35)
}

function ensureAudio(): { ctx: AudioContext; master: GainNode } | null {
  if (typeof window === 'undefined') return null
  try {
    if (!audioCtx || !masterGain) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext
      audioCtx = new Ctx()
      masterGain = audioCtx.createGain()
      masterGain.gain.value = masterVolumeValue()
      masterGain.connect(audioCtx.destination)
    }
    if (audioCtx.state === 'suspended') void audioCtx.resume()
    return { ctx: audioCtx, master: masterGain }
  } catch {
    return null
  }
}

function applyMasterVolume(): void {
  const graph = ensureAudio()
  if (!graph) return
  try {
    graph.master.gain.cancelScheduledValues(graph.ctx.currentTime)
    graph.master.gain.setTargetAtTime(
      masterVolumeValue(),
      graph.ctx.currentTime,
      0.015,
    )
  } catch {
    graph.master.gain.value = masterVolumeValue()
  }
}

/** Short tick so the slider change is audible even when TTS ignores volume. */
export function playVolumePreview(): void {
  if (!unlocked) return
  const graph = ensureAudio()
  if (!graph || voiceVolume <= 0) return
  try {
    const { ctx, master } = graph
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.2, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12)
    osc.connect(gain)
    gain.connect(master)
    osc.start(now)
    osc.stop(now + 0.14)
  } catch {
    /* ignore */
  }
}

/** Envelope peak for tones — loudness comes from masterGain / voiceVolume. */
function tonePeak(peak: number): number {
  return Math.max(0.0001, peak)
}

/** 0〜1。読み上げと警告音の両方に反映。 */
export function setVoiceVolume(v: number, opts?: { preview?: boolean }) {
  voiceVolume = Math.min(1, Math.max(0, v))
  try {
    localStorage.setItem(VOLUME_KEY, String(voiceVolume))
  } catch {
    /* ignore */
  }
  applyMasterVolume()
  // Chromium often ignores mid-utterance volume; poke the live utterance and
  // restart soft speech so the next line picks up the new level.
  if (activeUtterance) {
    try {
      activeUtterance.volume = utterVolume()
    } catch {
      /* ignore */
    }
  }
  if (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    (speaking || queue.length > 0) &&
    !(speaking && speakingPriority != null && speakingPriority <= 1)
  ) {
    hardCancelSpeech()
    scheduleDrain(40)
  }
  if (opts?.preview === false || !unlocked) return
  if (typeof window === 'undefined') return
  if (volumePreviewTimer != null) window.clearTimeout(volumePreviewTimer)
  volumePreviewTimer = window.setTimeout(() => {
    volumePreviewTimer = null
    playVolumePreview()
  }, 40)
}

export function isSpeechBusy(): boolean {
  return speaking || queue.length > 0 || briefActive
}

function clearUtterWatchdog(): void {
  if (utterWatchdog != null && typeof window !== 'undefined') {
    window.clearTimeout(utterWatchdog)
    utterWatchdog = null
  } else {
    utterWatchdog = null
  }
}

function clearResumeKeepAlive(): void {
  if (resumeKeepAliveId != null && typeof window !== 'undefined') {
    window.clearInterval(resumeKeepAliveId)
    resumeKeepAliveId = null
  } else {
    resumeKeepAliveId = null
  }
}

function armResumeKeepAlive(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  clearResumeKeepAlive()
  // Chrome pauses soft speech silently; only resume when actually paused.
  // Resuming while speaking causes a second overlapping voice on Chromium.
  resumeKeepAliveId = window.setInterval(() => {
    if (!speaking && queue.length === 0) {
      clearResumeKeepAlive()
      return
    }
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume()
      }
    } catch {
      /* ignore */
    }
  }, 4_000)
}

function clearDrainTimer(): void {
  if (drainTimer != null && typeof window !== 'undefined') {
    window.clearTimeout(drainTimer)
    drainTimer = null
  } else {
    drainTimer = null
  }
}

function scheduleDrain(delay: number): void {
  if (typeof window === 'undefined') return
  clearDrainTimer()
  const gen = utterGen
  drainTimer = window.setTimeout(() => {
    drainTimer = null
    if (gen !== utterGen) return
    drainQueue()
  }, delay)
}

/** Cancel browser TTS and invalidate in-flight utterance callbacks. */
function hardCancelSpeech(): void {
  utterGen += 1
  speaking = false
  speakingPriority = null
  activeUtterance = null
  clearUtterWatchdog()
  clearDrainTimer()
  clearResumeKeepAlive()
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel()
    } catch {
      /* ignore */
    }
  }
}

/** Hard stop — clears queue and cancels browser TTS. */
export function stopSpeech(): void {
  queue.length = 0
  briefActive = false
  utterKeepAlive.length = 0
  hardCancelSpeech()
}

/** Chromium often ignores SpeechSynthesis volume; still set the real level. */
function utterVolume(): number {
  if (voiceVolume <= 0) return 0
  return Math.min(1, Math.max(0, voiceVolume))
}

function refreshVoices(): void {
  if (!('speechSynthesis' in window)) return
  const voices = window.speechSynthesis.getVoices()
  if (!voices.length) return
  voicesReady = true
  // Pin the first good Japanese voice for the session — swapping mid-run
  // makes overlapping lines sound like two different people.
  if (cachedJaVoice) return
  const preferred = [
    /google.*(日本語|japanese)/i,
    /microsoft.*(nanami|haruka|ayumi|ichiro)/i,
    /kyoko/i,
    /otoya/i,
    /haruka/i,
    /japanese/i,
  ]
  for (const re of preferred) {
    const hit = voices.find((v) => re.test(v.name) || re.test(v.lang))
    if (hit) {
      cachedJaVoice = hit
      return
    }
  }
  cachedJaVoice =
    voices.find((v) => v.lang.toLowerCase().startsWith('ja')) ?? null
}

function ensureVoices(): SpeechSynthesisVoice | null {
  if (cachedJaVoice !== undefined && voicesReady) return cachedJaVoice
  refreshVoices()
  return cachedJaVoice ?? null
}

/** TTS向けに国名・記号・数字を読みやすく整形 */
export function forSpeech(raw: string): string {
  let s = raw
  const country: Record<string, string> = {
    USD: 'アメリカ',
    JPY: '日本',
    EUR: 'ユーロ圏',
    GBP: 'イギリス',
    AUD: 'オーストラリア',
    CAD: 'カナダ',
    CHF: 'スイス',
    NZD: 'ニュージーランド',
    CNY: '中国',
  }
  // 通貨ペア・指数を先に（国名置換で壊さない）
  s = s.replace(/\bUSD\/JPY\b/gi, 'ドル円')
  s = s.replace(/\bEUR\/USD\b/gi, 'ユーロドル')
  s = s.replace(/\bGBP\/JPY\b/gi, 'ポンド円')
  s = s.replace(/\bEUR\/JPY\b/gi, 'ユーロ円')
  s = s.replace(/\bAUD\/JPY\b/gi, '豪ドル円')
  s = s.replace(/\bAUD\/USD\b/gi, '豪ドル')
  s = s.replace(/\bUSD\/CHF\b/gi, 'ドルスイス')
  // 「恐怖指数 VIX」を英語読みさせない
  s = s.replace(/恐怖指数\s*VIX/gi, '恐怖指数')
  s = s.replace(/\bVIX\b/gi, 'ヴィックス')
  s = s.replace(/\b(USD|JPY|EUR|GBP|AUD|CAD|CHF|NZD|CNY)\b/g, (m) => country[m] ?? m)
  s = s.replace(/%/g, 'パーセント')
  s = s.replace(/\bpips?\b/gi, 'ピプス')
  s = s.replace(/\bFOMC\b/g, 'エフオーエムシー')
  s = s.replace(/\bECB\b/g, 'イーシービー')
  s = s.replace(/\bBOJ\b/gi, '日銀')
  s = s.replace(/\bNFP\b/g, '雇用統計')
  s = s.replace(/\bCPI\b/g, 'シーピーアイ')
  s = s.replace(/\bPCE\b/g, 'ピーシーイー')
  s = s.replace(/\bGDP\b/g, 'ジーディーピー')
  s = s.replace(/\bPMI\b/g, 'ピーエムアイ')
  s = s.replace(/\bISM\b/g, 'アイエスエム')
  s = s.replace(/\bPPI\b/g, 'ピーピーアイ')
  s = s.replace(/\bMPC\b/g, 'エムピーシー')
  s = s.replace(/\bFRB\b/g, 'エフアールビー')
  // 小数点を「てん」に（価格・指標の読み上げ用）
  s = s.replace(/(\d)\.(\d+)/g, '$1てん$2')
  return s.replace(/\s{2,}/g, ' ').trim()
}

function figuresLine(e: CalendarEvent): string {
  const parts: string[] = []
  if (e.previous) parts.push(`前回 ${e.previous}`)
  if (e.forecast) parts.push(`予想 ${e.forecast}`)
  if (e.actual) parts.push(`結果 ${e.actual}`)
  return parts.length ? parts.join('、') : '数値未掲載'
}

function parseFigure(v?: string): number | null {
  if (!v) return null
  const n = Number.parseFloat(v.replace(/[%KMB,]/gi, '').trim())
  return Number.isFinite(n) ? n : null
}

/** 結果と予想の比較コメント */
function resultVerdict(e: CalendarEvent): string {
  const a = parseFigure(e.actual)
  const f = parseFigure(e.forecast)
  if (a == null || f == null) return ''
  if (Math.abs(a - f) < 1e-9) return '予想どおり。'
  // 失業率などは低い方が良いが、汎用で上振れ/下振れのみ伝える
  return a > f ? '予想を上回りました。' : '予想を下回りました。'
}

/**
 * Chrome cuts off long SpeechSynthesisUtterance (~15s).
 * Split on Japanese sentence ends so each chunk finishes.
 */
export function splitSpeechChunks(text: string, maxLen = 88): string[] {
  const prepared = text.replace(/\s+/g, ' ').trim()
  if (!prepared) return []
  const parts = prepared.split(/(?<=[。．！？!?])/u)
  const chunks: string[] = []
  let buf = ''
  for (const raw of parts) {
    const piece = raw.trim()
    if (!piece) continue
    if (!buf) {
      buf = piece
      continue
    }
    if (buf.length + piece.length <= maxLen) {
      buf += piece
    } else {
      chunks.push(buf)
      buf = piece
    }
  }
  if (buf) chunks.push(buf)

  // Hard-split leftovers without punctuation.
  const out: string[] = []
  for (const c of chunks) {
    if (c.length <= Math.ceil(maxLen * 1.35)) {
      out.push(c)
      continue
    }
    for (let i = 0; i < c.length; i += maxLen) {
      out.push(c.slice(i, i + maxLen))
    }
  }
  return out
}

function drainQueue(): void {
  if (speaking) return
  if (!('speechSynthesis' in window)) return
  if (queue.length === 0) {
    briefActive = false
    return
  }
  if (utterVolume() <= 0) {
    // Volume muted — drop soft lines, keep critical briefly then stop.
    while (queue.length && queue[0]!.priority >= 2) queue.shift()
    if (!queue.length) {
      briefActive = false
      return
    }
  }

  // Orphan browser speech (after cancel race) — clear before starting another.
  try {
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      utterGen += 1
      window.speechSynthesis.cancel()
    }
  } catch {
    /* ignore */
  }

  // 優先度の高いものから
  queue.sort((a, b) => a.priority - b.priority)
  const next = queue.shift()!
  if (!unlocked && !next.force) {
    drainQueue()
    return
  }

  speaking = true
  speakingPriority = next.priority
  const gen = utterGen
  try {
    // Only unstick a paused engine — never resume while already speaking.
    try {
      if (window.speechSynthesis.paused) window.speechSynthesis.resume()
    } catch {
      /* ignore */
    }
    const spoken = forSpeech(next.text)
    const u = new SpeechSynthesisUtterance(spoken)
    u.lang = 'ja-JP'
    // Every line uses the rate-reading voice settings (no slower alert voice).
    u.rate = UTTER_RATE
    u.pitch = UTTER_PITCH
    const voice = ensureVoices()
    if (voice) {
      u.voice = voice
      // Re-assert lang from the pinned voice so Chrome doesn't swap speakers.
      if (voice.lang) u.lang = voice.lang
    }
    // Set volume AFTER voice — Chromium often ignores volume if set before.
    u.volume = utterVolume()
    activeUtterance = u
    utterKeepAlive.push(u)
    if (utterKeepAlive.length > 12) utterKeepAlive.shift()
    const finish = (delay: number) => {
      if (gen !== utterGen) return
      clearUtterWatchdog()
      if (activeUtterance === u) activeUtterance = null
      speaking = false
      speakingPriority = null
      scheduleDrain(delay)
    }
    u.onstart = () => {
      // Re-assert in case Chrome reset volume when the utterance started.
      try {
        u.volume = utterVolume()
      } catch {
        /* ignore */
      }
    }
    u.onend = () => finish(220)
    u.onerror = () => finish(100)
    // Watchdog: generous; extend while the engine is still speaking.
    clearUtterWatchdog()
    const approxMs = Math.min(
      180_000,
      Math.max(22_000, spoken.length * 420),
    )
    const armWatchdog = (ms: number) => {
      utterWatchdog = window.setTimeout(() => {
        if (gen !== utterGen || !speaking) return
        try {
          if (
            window.speechSynthesis.speaking ||
            window.speechSynthesis.pending
          ) {
            armWatchdog(10_000)
            return
          }
          window.speechSynthesis.cancel()
        } catch {
          /* ignore */
        }
        finish(40)
      }, ms)
    }
    armWatchdog(approxMs)
    armResumeKeepAlive()
    window.speechSynthesis.speak(u)
  } catch {
    if (gen === utterGen) {
      speaking = false
      speakingPriority = null
      activeUtterance = null
      clearUtterWatchdog()
    }
  }
}

/**
 * 読み上げ。priority が低いほど優先。
 * critical は進行中を中断して即読み。rate(3) はキューが空のときだけ。
 * 長文はチャンク分割して途中切れを防ぐ。
 */
export function speak(
  text: string,
  opts?: { force?: boolean; priority?: Priority; interrupt?: boolean },
): void {
  if (!unlocked && !opts?.force) return
  if (!('speechSynthesis' in window)) return
  const priority = opts?.priority ?? 2
  const force = !!opts?.force
  const interrupt = opts?.interrupt ?? priority === 0
  const chunks = splitSpeechChunks(text)
  if (!chunks.length) return

  // レート: 待ちのソフト行は捨てて枠を確保。クリティカル中はスキップ。
  // 進行中のレート(3)は途中キャンセルしない（「1分前から」で止まる主因）。
  if (priority >= 3) {
    if (speaking && speakingPriority != null && speakingPriority <= 1) return
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i]!.priority >= 2) queue.splice(i, 1)
    }
    if (speaking && speakingPriority === 2) {
      hardCancelSpeech()
      briefActive = false
    }
  }

  // Never yank an in-flight rate line — user wants レート to finish.
  const yank =
    interrupt && !(speaking && speakingPriority != null && speakingPriority >= 3)
  if (yank) {
    hardCancelSpeech()
    // critical 以外の待ちは残す / critical 時は低優先を落とす
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i]!.priority >= 2) queue.splice(i, 1)
    }
  } else if (interrupt && speaking && speakingPriority != null && speakingPriority >= 3) {
    // Drop waiting soft lines, but keep the rate utterance running.
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i]!.priority >= 2 && queue[i]!.priority < 3) queue.splice(i, 1)
    }
  }

  for (const chunk of chunks) {
    queue.push({ text: chunk, priority, force })
  }
  drainQueue()
}

/** Must be called from a user gesture (click). */
export function unlockAudio(): void {
  unlocked = true
  refreshVoices()
  if ('speechSynthesis' in window) {
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices)
    // iOS: getVoices が空のことがあるので一度ダミー発話で起こす
    try {
      window.speechSynthesis.getVoices()
    } catch {
      /* ignore */
    }
  }
  // Warm the shared graph under the user gesture (required on mobile).
  ensureAudio()
  applyMasterVolume()
  // Silent unlock — avoid the stiff「サインを読み上げます」line.
}

/** Speak pip magnitude so「7.2」does not glue onto「直近1分」. */
function pipsAmountJa(abs: number): string {
  if (abs >= 10) return abs.toFixed(0)
  const [whole, frac = '0'] = abs.toFixed(1).split('.')
  return `${whole}てん${frac}`
}

/**
 * Exported for tests — keep phrasing TTS-safe.
 * Pause after the window and after プラス/マイナス so synth does not say
 *「直近1分7てん2ピプス」(swallows the direction word).
 */
export function formatPipsChange(pips: number, windowJa: string): string {
  const abs = Math.abs(pips)
  if (Math.abs(pips) < 0.05) return `${windowJa}。ほぼ変わらず`
  const dir = pips > 0 ? 'プラス' : 'マイナス'
  return `${windowJa}。${dir}、${pipsAmountJa(abs)}ピプス`
}

/** Mid between bid/ask — 「間をとった中央値」for rate TTS. */
export function midTextFromBidAsk(
  bid: string,
  ask: string,
  fallback?: string,
): string | null {
  const b = Number(bid)
  const a = Number(ask)
  if (Number.isFinite(b) && Number.isFinite(a) && a >= b) {
    const digits = Math.max(
      bid.includes('.') ? (bid.split('.')[1]?.length ?? 0) : 0,
      ask.includes('.') ? (ask.split('.')[1]?.length ?? 0) : 0,
    )
    return ((b + a) / 2).toFixed(digits)
  }
  if (fallback != null && Number.isFinite(Number(fallback))) return fallback
  return null
}

export function speakRate(
  pairLabel: string,
  price: string,
  _action: string,
  quote?: { bid: string; ask: string },
  change?: { pips1m?: number | null; pips5m?: number | null; include5m?: boolean },
): void {
  if (!rateVoiceOn) return
  // Signal speech is change-only (announceEntry / announceReady). Never say 待機 here.
  void _action
  const mid =
    (quote ? midTextFromBidAsk(quote.bid, quote.ask, price) : null) ?? price
  // Mid only, plain number — no「中央値」prefix.
  const lines = [`${pairLabel}。${mid}円。`]
  if (change?.pips1m != null && Number.isFinite(change.pips1m)) {
    lines.push(`${formatPipsChange(change.pips1m, '直近1分')}。`)
  }
  if (
    change?.include5m &&
    change.pips5m != null &&
    Number.isFinite(change.pips5m)
  ) {
    lines.push(`${formatPipsChange(change.pips5m, '直近5分')}。`)
  }
  enqueueRateLines(lines)
}

/**
 * Push rate clauses without yanking an in-flight rate line.
 * Cleares only waiting soft items once, then appends all clauses.
 */
function enqueueRateLines(lines: string[]): void {
  if (!unlocked) return
  if (!('speechSynthesis' in window)) return
  if (speaking && speakingPriority != null && speakingPriority <= 1) return

  for (let i = queue.length - 1; i >= 0; i--) {
    if (queue[i]!.priority >= 2) queue.splice(i, 1)
  }
  // Replace a waiting/old soft line; never yank an in-flight rate clause.
  if (speaking && speakingPriority === 2) {
    hardCancelSpeech()
    briefActive = false
  }

  for (const line of lines) {
    for (const chunk of splitSpeechChunks(line, 72)) {
      queue.push({ text: chunk, priority: 3, force: false })
    }
  }
  drainQueue()
}

export function announceEntry(
  action: 'LONG' | 'SHORT',
  price: string,
  risk?: {
    sl: number
    tp: number
    unit: string
    session?: string
    grade?: string
    prime?: boolean
    pairLabel?: string
  },
): void {
  if (entrySoundOn) playEntryBeep(action)
  const side = action === 'LONG' ? 'ロング' : 'ショート'
  const sl = risk?.sl ?? 3
  const tp = risk?.tp ?? 6
  const unit = risk?.unit ?? 'ピプス'
  const who = risk?.pairLabel ? `${risk.pairLabel}。` : ''
  const sess = risk?.session ? `${risk.session}。` : ''
  const tier =
    risk?.prime || risk?.grade === 'S' || risk?.grade === 'A'
      ? '推奨'
      : risk?.grade && risk.grade !== '—'
        ? '標準'
        : ''
  const grade =
    risk?.grade && risk.grade !== '—'
      ? `${tier}品質${risk.grade}。`
      : ''
  speak(
    `${who}${sess}${side}エントリー。${grade}価格 ${price}。損切り${sl}${unit}、利確${tp}${unit}。`,
    { force: true, priority: 0, interrupt: true },
  )
}

/** Lab (shadow) Donchian-fade alert: short, order-ready, interrupts the queue. */
export function announceLabSignal(opts: {
  side: 'BUY' | 'SELL'
  sl: number
  tp: number
  beTrig: number
  hold: number
}): void {
  if (entrySoundOn) playEntryBeep(opts.side === 'BUY' ? 'LONG' : 'SHORT')
  const side = opts.side === 'BUY' ? '買い' : '売り'
  speak(
    `ラボ、ドンチャン、${side}。成行で今すぐ。損切り${opts.sl}ピプス。利確${opts.tp}ピプス。${opts.beTrig}ピプスで建値ロック。${opts.hold}分で手仕舞い。`,
    { force: true, priority: 0, interrupt: true },
  )
}

/** Lab approach-standby: near the channel, do not enter yet. */
export function announceLabStandby(opts: {
  side: 'BUY' | 'SELL'
  remainPips: number
}): void {
  if (entrySoundOn) playReadyBeep(opts.side)
  const side = opts.side === 'BUY' ? '買い' : '売り'
  const dist = Number.isFinite(opts.remainPips)
    ? `あと${opts.remainPips.toFixed(1)}ピプス。`
    : ''
  speak(
    `ラボ、ドンチャン、待機。${side}寄り。${dist}まだ入らないで。チャネル待ち。`,
    { force: true, priority: 1, interrupt: false },
  )
}

/** Softer pre-warn: confirms aligned, UT trail approaching — do not enter yet. */
export function announceReady(
  side: 'BUY' | 'SELL',
  trailPips: number | null,
  entryPrice?: number | null,
  digits = 3,
  pairLabel?: string,
): void {
  if (entrySoundOn) playReadyBeep(side)
  const dir = side === 'BUY' ? '買い' : '売り'
  const who = pairLabel ? `${pairLabel}。` : ''
  const level =
    entryPrice != null && Number.isFinite(entryPrice)
      ? `${dir}目安 ${entryPrice.toFixed(digits)}。`
      : ''
  const dist =
    trailPips != null && Number.isFinite(trailPips)
      ? `あと${trailPips.toFixed(1)}ピプス。`
      : ''
  speak(
    `${who}エントリー準備。${dir}寄り。${level}${dist}まだ入らないで。フリップ待ち。`,
    {
      force: true,
      priority: 0,
      interrupt: true,
    },
  )
}

/**
 * Chrome soft-pauses / stalls TTS after long sessions or background tabs.
 * Call on visibility/focus; safe to call often.
 */
export function nudgeSpeechEngine(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume()
    }
    // Engine thinks we're speaking but nothing is in flight — unstick queue.
    if (
      speaking &&
      !window.speechSynthesis.speaking &&
      !window.speechSynthesis.pending
    ) {
      speaking = false
      speakingPriority = null
      activeUtterance = null
      clearUtterWatchdog()
      scheduleDrain(40)
      return
    }
    if (speaking || queue.length > 0) armResumeKeepAlive()
  } catch {
    /* ignore */
  }
}

export function playReadyBeep(side: 'BUY' | 'SELL'): void {
  if (!unlocked || !entrySoundOn) return
  const graph = ensureAudio()
  if (!graph) return
  try {
    const { ctx, master } = graph
    const now = ctx.currentTime
    const f = side === 'BUY' ? 740 : 520
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.value = f
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(tonePeak(0.1), now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18)
    osc.connect(gain)
    gain.connect(master)
    osc.start(now)
    osc.stop(now + 0.22)
  } catch {
    /* ignore */
  }
}

export function playEntryBeep(action: 'LONG' | 'SHORT'): void {
  if (!unlocked || !entrySoundOn) return
  const graph = ensureAudio()
  if (!graph) return
  try {
    const { ctx, master } = graph
    const now = ctx.currentTime
    const freqs = action === 'LONG' ? [880, 1174] : [660, 440]
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = f
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(
        tonePeak(0.18),
        now + 0.02 + i * 0.08,
      )
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28 + i * 0.1)
      osc.connect(gain)
      gain.connect(master)
      osc.start(now + i * 0.08)
      osc.stop(now + 0.35 + i * 0.1)
    })
  } catch {
    /* ignore */
  }
}

function playAlertBeep(importance: number): void {
  if (!unlocked) return
  const graph = ensureAudio()
  if (!graph) return
  try {
    const { ctx, master } = graph
    const now = ctx.currentTime
    const base = importance >= 5 ? 988 : importance >= 4 ? 784 : 660
    ;[0, 0.18, 0.36].forEach((delay, i) => {
      if (importance < 4 && i > 1) return
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = base
      gain.gain.setValueAtTime(0.0001, now + delay)
      gain.gain.exponentialRampToValueAtTime(
        tonePeak(0.16),
        now + delay + 0.02,
      )
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.14)
      osc.connect(gain)
      gain.connect(master)
      osc.start(now + delay)
      osc.stop(now + delay + 0.16)
    })
  } catch {
    /* ignore */
  }
}

/** 重大ニュース用：はっきり分かる短いアラーム（警告ビープより強め）。 */
export function playMajorNewsAlarm(importance = 5): void {
  if (!unlocked) return
  const graph = ensureAudio()
  if (!graph) return
  try {
    const { ctx, master } = graph
    const now = ctx.currentTime
    const bursts = importance >= 5 ? 5 : 4
    const hi = importance >= 5 ? 1480 : 1240
    const lo = importance >= 5 ? 880 : 740
    for (let i = 0; i < bursts; i++) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = i % 2 === 0 ? 'square' : 'sawtooth'
      osc.frequency.value = i % 2 === 0 ? hi : lo
      const t0 = now + i * 0.14
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(tonePeak(0.26), t0 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12)
      osc.connect(gain)
      gain.connect(master)
      osc.start(t0)
      osc.stop(t0 + 0.14)
    }
  } catch {
    /* ignore */
  }
}

/** Strip wire labels so TTS does not say English source names. */
export function cleanHeadlineForSpeech(title: string): string {
  return translateHeadline(
    title
      .replace(
        /^(Reuters|FJ|ForexLive|Investing|FirstSquawk|DeItaone|LiveSquawk|FXStreet|InvestingLive|Timiraos|KathyLien|Chandler|PipCzar|JamesChen|FRB|ECB|日銀|BOJ|JFX小林|石川久美子|井口喜雄|YEN蔵|トランプ|ベッセント|ロイター|ブルームバーグ|日経|フィナンシャルジュース|フォレックスライブ|インベスティング)\s*·\s*/i,
        '',
      )
      .replace(/\s*[-–—]\s*Reuters\s*$/i, '')
      .replace(/\s*\|\s*ロイター\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim(),
  )
}

export function isMajorNewsImportance(importance: number): boolean {
  return importance >= 4
}

/** 介入警戒：長めのサイレン（下落専用） */
export function playInterventionSiren(): void {
  if (!unlocked || !shockAlertOn) return
  const graph = ensureAudio()
  if (!graph) return
  try {
    const { ctx, master } = graph
    const now = ctx.currentTime
    // Alternating high/low wail ~1.6s
    const steps = [
      { f: 880, d: 0.18 },
      { f: 1175, d: 0.18 },
      { f: 780, d: 0.18 },
      { f: 1320, d: 0.2 },
      { f: 700, d: 0.18 },
      { f: 1480, d: 0.22 },
      { f: 660, d: 0.2 },
      { f: 990, d: 0.22 },
    ]
    let t = now
    for (const s of steps) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(s.f, t)
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(tonePeak(0.28), t + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + s.d)
      osc.connect(gain)
      gain.connect(master)
      osc.start(t)
      osc.stop(t + s.d + 0.02)
      t += s.d * 0.92
    }
  } catch {
    /* ignore */
  }
}

/** ドル円急落 → 介入警戒（サイレン＋複数回読み上げ） */
export function announceInterventionWatch(opts: {
  pips: number
  label: string
}): void {
  if (!shockAlertOn) return
  playInterventionSiren()
  if (!unlocked) return
  const line = `介入警戒。ドル円が${opts.label}で約${opts.pips.toFixed(0)}ピプス下落。介入警戒。`
  for (let i = 0; i < 3; i++) {
    speak(line, { force: true, priority: 0, interrupt: i === 0 })
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification('KEHAI · 介入警戒', {
        body: `USDJPY ${opts.label} −${opts.pips.toFixed(0)}p`,
        tag: 'intervention',
      })
    } catch {
      /* ignore */
    }
  }
}

/** 急変専用：短く強いサイレン風ビープ（上下で音色を変える） */
export function playShockBeep(direction: 'UP' | 'DOWN'): void {
  if (!unlocked || !shockAlertOn) return
  const graph = ensureAudio()
  if (!graph) return
  try {
    const { ctx, master } = graph
    const now = ctx.currentTime
    const freqs =
      direction === 'UP'
        ? [880, 1175, 1480, 1175]
        : [740, 554, 415, 554]
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = i % 2 === 0 ? 'square' : 'sawtooth'
      osc.frequency.value = f
      const t0 = now + i * 0.09
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(tonePeak(0.22), t0 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1)
      osc.connect(gain)
      gain.connect(master)
      osc.start(t0)
      osc.stop(t0 + 0.12)
    })
  } catch {
    /* ignore */
  }
}

/** 急変アラート（警告音＋読み上げ＋原因要約） */
export function announceShock(hit: {
  direction: 'UP' | 'DOWN'
  pips: number
  windowSec: number
  label?: string
  pairLabel?: string
  causeSummary?: string
}): void {
  if (!shockAlertOn) return
  playShockBeep(hit.direction)
  if (!unlocked) return
  const dir = hit.direction === 'UP' ? '急騰' : '急落'
  const pair = hit.pairLabel ? `${hit.pairLabel}、` : ''
  const when =
    hit.label ??
    (hit.windowSec >= 60
      ? `${Math.round(hit.windowSec / 60)}分`
      : `${hit.windowSec}秒`)
  const cause = hit.causeSummary ? `原因調査。${hit.causeSummary}` : ''
  speak(
    `急変警告。${pair}${when}で${dir}、約${hit.pips.toFixed(0)}ピプス。${cause}`,
    { force: true, priority: 0, interrupt: true },
  )
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(`KEHAI · 急変 ${dir}`, {
        body:
          hit.causeSummary ??
          `${hit.pairLabel ?? ''} ${hit.pips.toFixed(0)}p / ${when}`,
        tag: 'shock',
      })
    } catch {
      /* ignore */
    }
  }
}

/** Speech-friendly asset name (match rate-line diction). */
export function speechAssetLabel(label: string): string {
  const t = label.trim()
  if (/VIX|恐怖指数/i.test(t)) return '恐怖指数'
  if (/ナスダック|NASDAQ|NDX|USTEC/i.test(t)) return 'ナスダック'
  if (/日経|NIKKEI|JP225/i.test(t)) return '日経平均'
  if (/ダウ|DOW|US30/i.test(t)) return 'ダウ'
  if (/原油|WTI|USOIL/i.test(t)) return '原油'
  if (/金|ゴールド|XAU/i.test(t)) return '金'
  if (/ドル指数|DXY/i.test(t)) return 'ドル指数'
  return t
}

/** TTS line for mover % moves — never round to「約0」. Rate-like diction. */
export function formatMoverSpeechLine(opts: {
  pairLabel: string
  direction: 'UP' | 'DOWN'
  movePct: number
  windowMin?: number
  summary?: string
}): string {
  const name = speechAssetLabel(opts.pairLabel)
  const dir = opts.direction === 'UP' ? '急騰' : '急落'
  const mins = Math.max(1, Math.round(opts.windowMin ?? 5))
  const pct = Math.abs(opts.movePct)
  const pctText =
    pct >= 10 ? pct.toFixed(1) : pct >= 0.1 ? pct.toFixed(2) : pct.toFixed(2)
  // Same cadence as rate lines: short clauses, no「変動警告」prefix.
  return `${name}。${mins}分で${pctText}パーセント${dir}。`
}

/**
 * 異変パネル用：ポップと同時に読み上げ。
 * 変動はパーセントで1回のみ。デスク急変は従来どおり。
 * @returns 読み上げ回数
 */
export function announceAnomalyPanel(opts: {
  pairLabel: string
  direction: 'UP' | 'DOWN'
  label: string
  pips: number
  summary: string
  confidence: 'high' | 'medium' | 'low'
  kind?: string
  /** Percent move for context movers (e.g. 0.41). */
  movePct?: number
  /** Window in minutes for mover speech (default 5). */
  windowMin?: number
  /** start=初回 / searching=探索中の再読み / update=原因更新 */
  phase?: 'start' | 'searching' | 'update'
}): number {
  if (!shockAlertOn) return 0
  const phase = opts.phase ?? 'start'
  const isMover = opts.kind === 'mover'
  // 変動は初回1回だけ。探索中・更新の再読み上げはしない。
  if (isMover && phase !== 'start') return 0
  // Movers use rate-style TTS (no shock siren / no critical voice).
  if (phase === 'start' && !isMover) playShockBeep(opts.direction)
  if (!unlocked) return 0

  if (isMover) {
    const pct = opts.movePct ?? opts.pips
    if (!(pct > 0) || !Number.isFinite(pct)) return 0
    const line = formatMoverSpeechLine({
      pairLabel: opts.pairLabel,
      direction: opts.direction,
      movePct: pct,
      windowMin: opts.windowMin ?? 5,
      summary: opts.summary,
    })
    // Priority 3 = same engine rate / voice path as レート読み上げ.
    speak(line, { force: true, priority: 3, interrupt: false })
    return 1
  }

  const dir = opts.direction === 'UP' ? '急騰' : '急落'
  const summary = (opts.summary || '').trim()
  const causeLine =
    phase === 'searching'
      ? summary
        ? `原因候補。${summary}。引き続き原因を探しています`
        : '原因を探しています'
      : phase === 'update'
        ? summary
          ? `原因更新。${summary}`
          : '原因を更新しました'
        : summary
          ? `原因候補。${summary}`
          : '原因を探しています'

  const repeats =
    phase === 'searching'
      ? 1
      : phase === 'update'
        ? opts.confidence === 'high'
          ? 2
          : 1
        : opts.confidence === 'high'
          ? 2
          : 1

  const mag =
    Number.isFinite(opts.pips) && opts.pips >= 1
      ? `約${opts.pips.toFixed(0)}ピプス`
      : `約${Math.max(0.1, opts.pips).toFixed(1)}ピプス`
  const line = `急変警告。${opts.pairLabel}、${opts.label}で${dir}、${mag}。${causeLine}`
  for (let i = 0; i < repeats; i++) {
    speak(line, {
      force: true,
      priority: 0,
      interrupt: i === 0 && phase !== 'searching',
    })
  }
  return repeats
}

/** 異変パネルを手動で閉じるとき、読み上げも止める。 */
export function endAnomalyPanelSpeech(): void {
  stopSpeech()
}

/** ~5分前（または lead）アラート */
export function announceEventWarning(
  e: CalendarEvent,
  minutesLeft: number,
  opts?: { urgent?: boolean },
): void {
  if (!newsVoiceOn) return
  playAlertBeep(e.importance)
  const mins = Math.max(0, Math.round(minutesLeft))
  const kind = e.kind === 'speech' ? '要人発言' : '経済指標'
  const urgency =
    opts?.urgent || mins <= 1
      ? 'まもなく発表。'
      : mins <= 5
        ? `あと約${mins}分。`
        : `約${mins}分後。`
  speak(
    `${kind}アラート。重要度${e.importance}。${e.country}、${e.title}。${urgency}${figuresLine(e)}。`,
    { force: true, priority: 1 },
  )
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(`KEHAI · 重要度${e.importance}`, {
        body: `${e.country} ${e.title} · あと約${mins}分\n${figuresLine(e)}`,
        tag: e.id,
      })
    } catch {
      /* ignore */
    }
  }
}

/** 結果反映時の読み上げ（actual が入ったとき）— 数値＋簡潔な市場影響のみ */
export function announceEventResult(e: CalendarEvent): void {
  if (!newsVoiceOn) return
  const verdict = resultVerdict(e)
  const impact = buildNewsSpeechBriefSync({
    title: `${e.country} ${e.title} ${verdict} ${figuresLine(e)}`,
  }).outcome
  const parts = [
    `指標結果。${e.country}、${e.title}`,
    figuresLine(e),
    verdict.replace(/。$/u, ''),
    impact,
  ].filter((p) => p && p.trim())
  speak(`${parts.join('。')}。`, { force: true, priority: 1 })
}

/** 最新ヘッドライン。全文は読まず、自動要約＋結果影響のみ。重大はアラーム。 */
export function announceHeadline(
  title: string,
  opts?: {
    importance?: number
    summary?: string
    /** Prebuilt brief from buildNewsSpeechBrief — preferred. */
    brief?: NewsSpeechBrief
  },
): void {
  if (!newsVoiceOn) return
  if (!isMarketVoiceHeadline(title)) return
  const cleaned = cleanHeadlineForSpeech(title)
  if (!cleaned && !opts?.brief?.fact) return
  const brief =
    opts?.brief ??
    buildNewsSpeechBriefSync({
      title: cleaned || title,
      summary: opts?.summary,
    })
  const body = brief.line.replace(/、?以下略/g, '').trim()
  if (!body) return
  const imp = opts?.importance ?? 2
  const major = isMajorNewsImportance(imp)
  if (major) playMajorNewsAlarm(imp)
  const tag = major
    ? imp >= 5
      ? '重大ニュース'
      : '重要ニュース'
    : imp >= 3
      ? '注目ニュース'
      : '最新ニュース'
  speak(`${tag}。${body}`, {
    force: true,
    priority: major ? 1 : 2,
    interrupt: major,
  })
}

/** 要人発言の予告（当日〜直近） */
export function announceSpeech(e: CalendarEvent, minutesLeft: number): void {
  if (!newsVoiceOn) return
  playAlertBeep(e.importance)
  const mins = Math.max(0, Math.round(minutesLeft))
  const when =
    mins <= 1
      ? 'まもなく'
      : mins <= 5
        ? `あと約${mins}分`
        : mins <= 60
          ? `約${mins}分後`
          : `約${Math.round(mins / 60)}時間後`
  speak(
    `要人発言。重要度${e.importance}。${e.country}、${e.title}。${when}。`,
    { force: true, priority: 1 },
  )
}

/** 直近の高重要度指標をまとめて読み上げ */
export function announceUpcomingBrief(events: CalendarEvent[]): void {
  if (!newsVoiceOn || events.length === 0) return
  const lines = events.slice(0, 4).map((e) => {
    const mins = Math.max(0, Math.round((e.time - Date.now() / 1000) / 60))
    const kind = e.kind === 'speech' ? '発言' : '指標'
    const when =
      mins <= 0 ? 'まもなく' : mins < 60 ? `あと${mins}分` : `あと${Math.round(mins / 60)}時間`
    return `${kind}、${e.country}、${e.title}、重要度${e.importance}、${when}`
  })
  briefActive = true
  speak(`本日の注目。${lines.join('。')}。`, { force: true, priority: 2 })
}

/**
 * 手動「まとめ」トグル。再生中なら停止、止まっていれば読み上げ開始。
 * @returns true if started, false if stopped.
 */
export function announceBriefNow(events: CalendarEvent[]): boolean {
  if (briefActive || speaking || queue.length > 0) {
    stopSpeech()
    speak('読み上げを止めました。', { force: true, priority: 1, interrupt: true })
    return false
  }
  if (!events.length) {
    briefActive = true
    speak('直近の高重要度指標はありません。', { force: true, priority: 2 })
    return true
  }
  // Ensure news channel can speak even if toggle was off for auto alerts.
  const prev = newsVoiceOn
  newsVoiceOn = true
  announceUpcomingBrief(events)
  newsVoiceOn = prev
  return true
}

export async function requestNotifyPermission(): Promise<void> {
  if (typeof Notification === 'undefined') return
  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission()
    } catch {
      /* ignore */
    }
  }
}
