import { useEffect, useMemo, useRef, useState } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { PriceChart, type OverlayId } from './components/PriceChart'
import { BookPanel } from './components/BookPanel'
import { CalendarFocusPanel } from './components/CalendarFocusPanel'
import { LatestNewsBox } from './components/LatestNewsBox'
import { ContextCharts } from './components/ContextCharts'
import { SpeechMarquee } from './components/SpeechMarquee'
import { HistPerformancePanel } from './components/HistPerformancePanel'
import { FusionPanel } from './components/FusionPanel'
import { LearnPanel } from './components/LearnPanel'
import { DayReportPanel } from './components/DayReportPanel'
import { LabShadowPanel } from './components/LabShadowPanel'
import { LabFleetPanel } from './components/LabFleetPanel'
import { labProductBanner } from './lib/labProduct'
import {
  closeLabJournalTrade,
  loadLabJournal,
  saveLabJournal,
  upsertLabJournal,
  type LabJournalTrade,
} from './lib/labJournal'
import {
  acceptShadowProposal,
  syncJournalFromShadow,
} from './lib/labJournalSync'
import {
  learnLab,
  loadLabLearn,
  saveLabLearn,
  type LabLearnOverlay,
} from './lib/labLearn'
import { applyCoreDelta, evolveLabCore } from './lib/labCoreEvolve'
import {
  loadLabCore,
  saveLabCore,
  type LabCoreState,
} from './lib/labCoreStore'
import { setLabActiveSpec } from './lib/labActiveSpec'
import {
  buildLabCloudBundle,
  loadSyncKey,
  loadSyncMeta,
  saveSyncMeta,
  syncLabCloudRoundTrip,
  type LabCloudBundle,
  type LabSyncMeta,
} from './lib/labCloudSync'
import { getDeskPairProfile } from './lib/deskPairProfiles'
import { SystemReportPanel } from './components/SystemReportPanel'
import { useLabShadow } from './hooks/useLabShadow'
import { PEAK_LIVE_ALERTS } from './lib/strategyLive'
import {
  LAB_DONCHIAN_SPEC,
  labStandby,
  labOrderCard,
} from './lib/labDonchian'
import { labChartMarkers } from './lib/labChartMarkers'
import { labBoardSignal } from './lib/labBoardSignal'
import { getLabActiveSpec } from './lib/labActiveSpec'
import {
  loadLabManual,
  saveLabManual,
  type LabManualEntry,
} from './lib/labManual'
import {
  dailyRollup,
  jstKeyFromSec,
  loadSigLedger,
  rollupWindows,
  saveSigLedger,
  stepSigLedger,
  type SigLedgerState,
} from './lib/shadowLedger'
import { DeskOpsPanel } from './components/DeskOpsPanel'
import { DeskRatesPanel } from './components/DeskRatesPanel'
import { SessionStatsPanel } from './components/SessionStatsPanel'
import { SimpleBoard } from './components/SimpleBoard'
import {
  evaluateFusionConfluence,
  type FusionConfluence,
} from './lib/fusionConfluence'
import { SESSION_PROFILES, type FxSession } from './lib/apex'
import { histCandlesUrl, histSignalsUrl, liveMetaUrl } from './lib/http'
import {
  evaluateFreshness,
  formatAgeSec,
  type FreshStatus,
  type LiveMeta,
} from './lib/liveFreshness'
import {
  fetchLiveCandles,
  mergeArchiveCandles,
  mergeRemoteCandles,
  preserveLiveTip,
  sanitizeCandles,
} from './lib/liveRates'
import { MOVE_BARS } from './lib/contextWatch'
import { useContextQuotes } from './hooks/useContextQuotes'
import { useDeskAnomalyWatch } from './hooks/useDeskAnomalyWatch'
import { useLiveQuotes } from './hooks/useLiveQuotes'
import {
  ANOMALY_BOOST_POLL_MS,
  buildContextAnomaly,
  investigateAnomalyCause,
  investigateContextAnomaly,
  type DeskAnomaly,
} from './lib/anomalyCause'
import type { ShockHit } from './lib/shockDetect'
import { computeEntryGate, deriveBoardSignal } from './lib/entryGate'
import { resolveManualClose } from './lib/tradeClose'
import { computeOpenLevels, floatingOpenPips } from './lib/openMark'
import { simulateHistTrades } from './lib/histTrades'
import {
  scanPeakBook,
  type BookScanResult,
} from './lib/peakBook'
import {
  HIST_FROM_UNIX,
  listHistoricalSignals,
  mergeHistSignals,
  type HistSignal,
} from './lib/signalHistory'
import type { Candle } from './lib/marketData'
import {
  eventsDueSoon,
  fetchCalendarBundle,
  fetchHeadlines,
  isMarketVoiceHeadline,
  type CalendarEvent,
  type Headline,
} from './lib/newsFeed'
import { crossedNyClose } from './lib/nyDeskDay'
import {
  areOfficialXCooling,
  fetchOfficialXHeadlines,
  fetchSquawkXHeadlines,
  fetchXHeadlines,
  isSquawkPost,
  mergeDeskHeadlines,
} from './lib/xFeed'
import { applyStatPrints } from './lib/xPrints'
import {
  getPair,
  TIMEFRAMES,
  unitLabel,
  type PairId,
  type Timeframe,
} from './lib/pairs'
import {
  cancelOpen,
  clearSessionStats,
  closeTradeWithSlip,
  disableWeakSessions,
  enableAllSessions,
  exportStatsCsv,
  isDailyLossHalted,
  loadSessionStats,
  openTrade,
  saveSessionStats,
  todayNetPips,
  todayTradeCount,
  toggleSessionDisabled,
  weekCompare,
  type SessionStatsState,
} from './lib/sessionStats'
import { evaluateSlip } from './lib/slipGuard'
import {
  CONTEXT_WATCH_IDS,
  evaluateContextWatch,
  isContextOnly,
  isTradeablePair,
  type ContextWatchState,
} from './lib/contextWatch'
import { formatJstNow } from './lib/jstTime'
import {
  fetchBrokerBoardProxy,
  resolveBrokerBoard,
  type BrokerTick,
} from './lib/brokerBoard'
import { deskBoardSpreadPips } from './lib/filters'
import {
  displayBidAsk,
  entryNewsBlock,
  parsePriceInput,
} from './lib/deskGuards'
import { appendFill } from './lib/fillLog'
import {
  loadDeskMode,
  saveDeskMode,
  type DeskMode,
} from './lib/deskMode'
import { atr } from './lib/indicators'
import { evaluateSimple, SIMPLE } from './lib/simpleSignal'
import { mergePeakPolicyForPair } from './lib/deskPairProfiles'
import {
  DESK_CORE_IDS,
  isDeskCorePair,
  type DeskPickRow,
} from './lib/deskCore'
import {
  rankDeskStrength,
  type DeskCurrencyStrength,
  type DeskPairStrength,
} from './lib/deskStrength'
import { DeskStrengthPanel } from './components/DeskStrengthPanel'
import {
  buildEntryPickModel,
  type EntryPickOption,
} from './lib/entryPick'
import {
  pickVolRotation,
  type VolRankRow,
} from './lib/volRotator'
import {
  defaultBrain,
  learn,
  loadBrain,
  mergeDisabledSessions,
  modeLabel,
  saveBrain,
  type BrainState,
} from './lib/traderBrain'
import {
  appendJournal,
  clearJournal,
  journalTradeLine,
  loadJournal,
  saveJournal,
  type JournalEntry,
} from './lib/tradeJournal'
import {
  buildLearnExport,
  downloadLearnExport,
} from './lib/learnExport'
import { buildEntryBoard, signalKey } from './lib/entryBoard'
import { bandImportance, learnFromHeadlines } from './lib/newsLearn'
import { buildNewsSpeechBrief } from './lib/newsSpeechBrief'
import type { ShockCauseReport } from './lib/shockCause'
import { ShockDetector } from './lib/shockDetect'
import {
  announceAnomalyPanel,
  announceBriefNow,
  announceEntry,
  announceLabSignal,
  announceLabStandby,
  announceEventResult,
  announceEventWarning,
  announceHeadline,
  announceReady,
  announceSpeech,
  announceUpcomingBrief,
  endAnomalyPanelSpeech,
  stopSpeech,
  getVoicePrefs,
  isSpeechBusy,
  isVoiceUnlocked,
  requestNotifyPermission,
  setEntrySoundOn,
  setNewsVoiceOn,
  setRateVoiceOn,
  setShockAlertOn,
  setVoiceVolume,
  midTextFromBidAsk,
  nudgeSpeechEngine,
  speak,
  speakRate,
  unlockAudio,
} from './lib/voice'
import {
  discordWebhookHint,
  getDiscordPrefs,
  notifyDiscordExit,
  notifyDiscordGo,
  notifyDiscordLab,
  isValidWebhookUrl,
  describeDiscordFailure,
  notifyDiscordReady,
  notifyDiscordTest,
  setDiscordOn,
  setDiscordWebhook,
  type DiscordExitKind,
} from './lib/discordNotify'
import './App.css'

const OVERLAYS: { id: OverlayId; label: string }[] = [
  { id: 'ut', label: 'UT' },
  { id: 'ssl', label: 'SSL' },
  { id: 'vwap', label: '出来高' },
  { id: 'ema', label: '移動平均' },
  { id: 'bb', label: 'バンド' },
]

export default function App() {
  const [pairId, setPairId] = useState<PairId>(() => {
    return 'USDJPY'
  })
  /** Optional auto chart switch — default off; operator picks from strength board. */
  const [pairAutoVol, setPairAutoVol] = useState(false)
  /** Peak desk GO rows retired — keep empty for entry-board compat. */
  const deskPicks: DeskPickRow[] = []
  const [volBestId, setVolBestId] = useState<PairId | null>(null)
  const [deskStrengthCcy, setDeskStrengthCcy] = useState<
    DeskCurrencyStrength[]
  >([])
  const [deskStrengthPairs, setDeskStrengthPairs] = useState<
    DeskPairStrength[]
  >([])
  const [deskStrengthLoading, setDeskStrengthLoading] = useState(false)
  const [contextSeries, setContextSeries] = useState<
    Partial<Record<PairId, Candle[]>>
  >({})
  const [contextWatch, setContextWatch] = useState<ContextWatchState | null>(
    null,
  )
  const [contextLoading, setContextLoading] = useState(false)
  const contextActiveRef = useRef<Set<PairId>>(new Set())
  const contextMoverRef = useRef<Set<PairId>>(new Set())
  const [timeframe, setTimeframe] = useState<Timeframe>('1m')
  // Clean TradingView-style candles by default; UT/SSL etc. are opt-in
  const [overlays, setOverlays] = useState<OverlayId[]>([])
  const [candles, setCandles] = useState<Candle[]>([])
  const [archiveSignals, setArchiveSignals] = useState<HistSignal[]>([])
  const [livePrice, setLivePrice] = useState<number | null>(null)
  const [booted, setBooted] = useState(false)
  const [, setLiveSource] = useState<string | null>(null)
  const [, setLiveError] = useState<string | null>(null)
  const [liveLoading, setLiveLoading] = useState(false)
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [calFetchedAt, setCalFetchedAt] = useState<number | null>(null)
  const [calSource, setCalSource] = useState<string | null>(null)
  const [headlines, setHeadlines] = useState<Headline[]>([])
  const [newsLoading, setNewsLoading] = useState(true)
  const [newsError, setNewsError] = useState<string | null>(null)
  const [voiceOn, setVoiceOn] = useState(false)
  const [rateVoice, setRateVoice] = useState(true)
  const [entrySound, setEntrySound] = useState(true)
  const [newsVoice, setNewsVoice] = useState(true)
  const [shockAlert, setShockAlert] = useState(true)
  const [volume, setVolume] = useState(() => getVoicePrefs().voiceVolume)
  const [discordOn, setDiscordOnState] = useState(
    () => getDiscordPrefs().on && getDiscordPrefs().configured,
  )
  const [discordConfigured, setDiscordConfigured] = useState(
    () => getDiscordPrefs().configured,
  )

  // Rehydrate DC prefs after load / other-tab edits (Webhook stays in localStorage).
  useEffect(() => {
    const sync = () => {
      const prefs = getDiscordPrefs()
      setDiscordConfigured(prefs.configured)
      setDiscordOnState(prefs.on && prefs.configured)
    }
    sync()
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === 'kehai.discord.webhook' ||
        e.key === 'kehai.discord.on' ||
        e.key == null
      ) {
        sync()
      }
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', sync)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', sync)
    }
  }, [])
  const [entryPickBusy, setEntryPickBusy] = useState(false)
  /** Dismissed desk signal keys (pair:action) until the action changes. */
  const [dismissedSignals, setDismissedSignals] = useState<Set<string>>(
    () => new Set(),
  )
  const [, setSigLedger] = useState<SigLedgerState>(() =>
    loadSigLedger(),
  )
  const labShadow = useLabShadow()
  const [labManual, setLabManual] = useState<LabManualEntry[]>(() =>
    loadLabManual(),
  )
  const [labJournal, setLabJournal] = useState<LabJournalTrade[]>(() =>
    loadLabJournal(),
  )
  const [labLearnState, setLabLearnState] = useState<LabLearnOverlay>(() =>
    loadLabLearn(),
  )
  const [labCore, setLabCore] = useState<LabCoreState>(() => loadLabCore())
  const [labSyncBusy, setLabSyncBusy] = useState(false)
  const [labSyncStatus, setLabSyncStatus] = useState<string | null>(null)
  const [labSyncMeta, setLabSyncMeta] = useState<LabSyncMeta>(() =>
    loadSyncMeta(),
  )
  const labSyncBootRef = useRef(false)

  useEffect(() => {
    setLabJournal((prev) => {
      const r = syncJournalFromShadow(prev, labShadow.trades, labManual)
      if (!r.changed) return prev
      saveLabJournal(r.journal)
      return r.journal
    })
  }, [labShadow.trades, labManual])

  useEffect(() => {
    setLabLearnState((prev) => {
      const next = learnLab({
        journal: labJournal,
        shadow: labShadow.trades,
        nowMs: Date.now(),
        prev,
      })
      saveLabLearn(next)
      return next
    })
    setLabCore((prev) => {
      const evolved = evolveLabCore({
        journal: labJournal,
        shadow: labShadow.trades,
        prev: prev.delta,
        nowMs: Date.now(),
      })
      const next: LabCoreState = {
        delta: evolved.delta,
        updatedAt: Date.now(),
        reasons: evolved.reasons,
      }
      saveLabCore(next)
      return next
    })
  }, [labJournal, labShadow.trades])

  useEffect(() => {
    setLabActiveSpec({
      ...applyCoreDelta(LAB_DONCHIAN_SPEC, labCore.delta),
      standbyPips: labLearnState.standbyPips,
      dayLossCap: labLearnState.dayLossCap,
    })
  }, [labCore, labLearnState])

  const applyLabBundle = (bundle: LabCloudBundle) => {
    saveLabJournal(bundle.journal)
    setLabJournal(bundle.journal)
    saveLabLearn(bundle.learn)
    setLabLearnState(bundle.learn)
    saveLabCore(bundle.core)
    setLabCore(bundle.core)
    setLabActiveSpec(applyCoreDelta(LAB_DONCHIAN_SPEC, bundle.core.delta))
  }

  const exportLabBundle = (): LabCloudBundle =>
    buildLabCloudBundle({
      journal: labJournal,
      learn: labLearnState,
      core: labCore,
    })

  const runLabCloudSync = async (reason: string) => {
    const key = loadSyncKey()
    if (!key) {
      setLabSyncStatus('同期キー未設定（新規キーか他端末のキーを保存）')
      return
    }
    setLabSyncBusy(true)
    setLabSyncStatus(`${reason}…`)
    const local = exportLabBundle()
    const r = await syncLabCloudRoundTrip({ syncKey: key, local })
    if (!r.ok) {
      const meta = {
        ...loadSyncMeta(),
        lastError: r.reason,
      }
      saveSyncMeta(meta)
      setLabSyncMeta(meta)
      setLabSyncStatus(r.reason)
      setLabSyncBusy(false)
      return
    }
    applyLabBundle(r.merged)
    const now = Date.now()
    const meta: LabSyncMeta = {
      ...loadSyncMeta(),
      lastPullAt: now,
      lastPushAt: now,
      lastError: null,
    }
    saveSyncMeta(meta)
    setLabSyncMeta(meta)
    setLabSyncStatus(
      `同期完了 · 履歴${r.merged.journal.length}本 · ${new Date(now).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })} JST`,
    )
    setLabSyncBusy(false)
  }

  useEffect(() => {
    if (labSyncBootRef.current) return
    labSyncBootRef.current = true
    if (!loadSyncKey()) return
    void runLabCloudSync('起動同期')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const labAlertedRef = useRef<number | null>(null)
  const labStandbyKeyRef = useRef<string | null>(null)
  const [autoRecord, setAutoRecord] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kehai-auto-record') !== '0'
    } catch {
      return true
    }
  })
  const [briefSpeaking, setBriefSpeaking] = useState(false)
  const [shockReport, setShockReport] = useState<{
    dir: 'UP' | 'DOWN'
    pips: number
    label: string
    cause: ShockCauseReport
    until: number
  } | null>(null)
  const [deskAnomaly, setDeskAnomaly] = useState<DeskAnomaly | null>(null)
  const anomalySpokenIdRef = useRef<string | null>(null)
  const anomalySpokenCauseRef = useRef<string | null>(null)
  const learnedShockId = useRef<string | null>(null)
  const deskAnomalyRef = useRef<DeskAnomaly | null>(null)
  /** 音ボタンOFF中は読み上げを再キューしない */
  const speechHaltedRef = useRef(false)
  const contextHuntSeenRef = useRef<Set<string>>(new Set())
  const [, setAlertIds] = useState<Set<string>>(() => new Set())
  const [stats, setStats] = useState<SessionStatsState>(() => loadSessionStats())
  const [statsRange, setStatsRange] = useState<7 | 14 | 0>(7)
  const [slipInput, setSlipInput] = useState(() => {
    try {
      return localStorage.getItem('kehai-default-slip') ?? '0.2'
    } catch {
      return '0.2'
    }
  })
  const [actualEntryInput, setActualEntryInput] = useState('')
  const [actualExitInput, setActualExitInput] = useState('')
  const [otherPnl, setOtherPnl] = useState('')
  const [liveBid, setLiveBid] = useState<number | null>(null)
  const [liveAsk, setLiveAsk] = useState<number | null>(null)
  const [brokerTick, setBrokerTick] = useState<BrokerTick | null>(null)
  const [fillLogTick, setFillLogTick] = useState(0)
  const [deskMode, setDeskMode] = useState<DeskMode>(() => loadDeskMode())
  const [lastQuoteAtMs, setLastQuoteAtMs] = useState<number | null>(null)
  const [metaFetchedAtSec, setMetaFetchedAtSec] = useState<number | null>(null)
  const [liveMeta, setLiveMeta] = useState<LiveMeta | null>(null)
  const [freshClock, setFreshClock] = useState(() => Date.now())
  const staleAnnounced = useRef(false)
  const [book, setBook] = useState<BookScanResult | null>(null)
  const [bookLoading, setBookLoading] = useState(false)
  const lastSpokenBar = useRef<number | null>(null)
  const lastEntryKey = useRef<string | null>(null)
  const lastReadyKey = useRef<string | null>(null)
  /** Desk-wide READY/GO change tracking (all 5 pairs). */
  const deskSignalSeenRef = useRef<Map<string, string>>(new Map())
  const warnedEvents = useRef<Set<string>>(new Set())
  const urgentWarned = useRef<Set<string>>(new Set())
  const spokenResults = useRef<Set<string>>(new Set())
  const spokenHeadlines = useRef<Set<string>>(new Set())
  const spokenSpeeches = useRef<Set<string>>(new Set())
  const briefDone = useRef(false)
  const shockRef = useRef<ShockDetector | null>(null)
  const eventsRef = useRef<CalendarEvent[]>([])
  const headlinesRef = useRef<Headline[]>([])
  /** 変動読み上げ用の価格履歴 {t:ms, price} */
  const priceHistRef = useRef<{ t: number; price: number }[]>([])
  const lastFiveSpoken = useRef<number | null>(null)
  const livePriceRef = useRef<number | null>(null)
  // Pair switch: allow the next non-WAIT signal to be spoken again.
  useEffect(() => {
    lastEntryKey.current = null
    lastReadyKey.current = null
  }, [pairId])

  // Share the 1s freshClock tick so the header seconds stay live.
  const jstClock = formatJstNow(freshClock)

  const pair = getPair(pairId)
  const inPosition = !!stats.open
  /** Keep last BUY/SELL actionable for a few minutes so entry button stays pressable. */
  const stickyOfferRef = useRef<{
    action: 'BUY' | 'SELL'
    session: FxSession
    sessionLabel: string | null
    slPips: number
    tpPips: number
    grade: string
    prime: boolean
    until: number
  } | null>(null)
  const [, bumpSticky] = useState(0)

  useEffect(() => {
    eventsRef.current = events
  }, [events])
  useEffect(() => {
    headlinesRef.current = headlines
  }, [headlines])

  useEffect(() => {
    const id = window.setTimeout(() => setBooted(true), 40)
    return () => window.clearTimeout(id)
  }, [])

  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    let archive: Candle[] = []

    async function loadArchive() {
      if (pairId !== 'USDJPY' || timeframe !== '1m') {
        archive = []
        setArchiveSignals([])
        return
      }
      try {
        const [barsRes, sigRes] = await Promise.all([
          fetch(histCandlesUrl(pairId, timeframe)),
          fetch(histSignalsUrl(pairId, timeframe)),
        ])
        if (barsRes.ok) {
          const data = (await barsRes.json()) as { candles?: Candle[] }
          if (data.candles?.length) {
            archive = sanitizeCandles(
              data.candles.filter((c) => c.time >= HIST_FROM_UNIX),
              60,
            )
          }
        }
        if (sigRes.ok) {
          const data = (await sigRes.json()) as { signals?: HistSignal[] }
          if (data.signals?.length && !cancelled) {
            setArchiveSignals(
              data.signals.filter((s) => s.time >= HIST_FROM_UNIX),
            )
          }
        } else if (archive.length && !cancelled) {
          setArchiveSignals(
            listHistoricalSignals(archive, pair, HIST_FROM_UNIX),
          )
        }
      } catch {
        archive = []
      }
    }

    async function load(initial: boolean) {
      if (initial) setLiveLoading(true)
      try {
        if (initial) await loadArchive()
        const live = await fetchLiveCandles(pairId, timeframe)
        if (cancelled) return
        if (live.candles.length >= 30) {
          setCandles((prev) => {
            const step =
              TIMEFRAMES.find((t) => t.id === timeframe)?.seconds ?? 60
            // Fresh pair/tf load: never merge with previous pair's bars.
            if (initial || prev.length < 30) {
              const tip = sanitizeCandles(live.candles, step)
              const merged = archive.length
                ? mergeArchiveCandles(archive, tip, step)
                : tip
              return preserveLiveTip([], merged, live.lastPrice)
            }
            const tip = mergeRemoteCandles(
              live.candles,
              prev.length > archive.length
                ? prev.slice(-Math.max(400, live.candles.length + 50))
                : prev,
              timeframe,
              livePriceRef.current,
            )
            const merged = archive.length
              ? mergeArchiveCandles(archive, tip, step)
              : tip
            return preserveLiveTip(prev, merged, livePriceRef.current)
          })
          if (live.lastPrice != null) {
            if (initial || livePriceRef.current == null) {
              setLivePrice(live.lastPrice)
            }
          }
          if (initial) {
            setLiveSource(live.source)
          }
          setLiveError(null)
        } else throw new Error('足が足りません')
      } catch (e) {
        if (cancelled) return
        setLiveError(e instanceof Error ? e.message : '取得失敗')
        if (initial) {
          setLiveSource(null)
          setCandles([])
          setArchiveSignals([])
        }
      } finally {
        if (!cancelled && initial) setLiveLoading(false)
      }
    }

    setArchiveSignals([])
    void load(true)
    // 履歴だけゆっくり更新（形成中足はティック側が担当）
    timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      void load(false)
    }, 60_000)

    // 他タブから戻ったとき: 欠けた分足をリモートで埋め直す
    const onVis = () => {
      if (document.visibilityState !== 'visible' || cancelled) return
      void load(false)
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', onVis)

    return () => {
      cancelled = true
      if (timer) window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', onVis)
    }
  }, [pairId, timeframe, pair])

  // ペア変更時は足・価格・急変検知を全部捨てる（前銘柄の tip マージで長いヒゲが付くのを防ぐ）
  // lastQuoteAtMs は残す — クリアすると「新規エントリーを停止」が誤発火し、確認のための銘柄切替が潰れる
  useEffect(() => {
    shockRef.current = new ShockDetector({
      pip: pair.pip,
      rules: [
        { windowSec: 60, thresholdPips: 20, label: '1分', cooldownSec: 60 },
        { windowSec: 600, thresholdPips: 50, label: '10分', cooldownSec: 180 },
      ],
    })
    priceHistRef.current = []
    lastFiveSpoken.current = null
    livePriceRef.current = null
    setCandles([])
    setLivePrice(null)
    setShockReport(null)
    setLiveBid(null)
    setLiveAsk(null)
    staleAnnounced.current = false
  }, [pairId, timeframe, pair.pip])

  // ライブ中央値を履歴に積む（変動読み上げ用・最大12分）
  useEffect(() => {
    livePriceRef.current = livePrice
    const boardMid =
      liveBid != null &&
      liveAsk != null &&
      Number.isFinite(liveBid) &&
      Number.isFinite(liveAsk) &&
      liveAsk >= liveBid
        ? (liveBid + liveAsk) / 2
        : livePrice
    if (boardMid == null || !Number.isFinite(boardMid)) return
    const now = Date.now()
    const hist = priceHistRef.current
    hist.push({ t: now, price: boardMid })
    const cut = now - 12 * 60_000
    while (hist.length && hist[0].t < cut) hist.shift()
  }, [livePrice, liveBid, liveAsk])

  // Active-chart ticks still stream; desk-wide shock watch covers all 5 pairs.
  useLiveQuotes({
    pairId,
    timeframe,
    pairLabel: pair.label,
    shockAlert: false,
    shockRef,
    eventsRef,
    headlinesRef,
    setLivePrice,
    setLiveBid,
    setLiveAsk,
    setLiveSource,
    setLiveError,
    setCandles,
    onShock: setShockReport,
    onShockClear: () => setShockReport(null),
    onQuote: () => setLastQuoteAtMs(Date.now()),
  })

  function presentAnomaly(a: DeskAnomaly) {
    // 関連はチャート表示のみ（読み上げ・探索パネルなし）
    if (a.kind === 'related') return
    // 経済指標由来は指標ボックス側に任せる（埋め込みポップなし）
    if (!a.cause.showPopup) {
      if (a.pairId === pairId) {
        setShockReport({
          dir: a.dir,
          pips: a.pips,
          label: a.label,
          cause: a.cause,
          until: a.huntUntilMs,
        })
      }
      return
    }
    setDeskAnomaly(a)
    if (anomalySpokenIdRef.current !== a.id) {
      anomalySpokenIdRef.current = a.id
      anomalySpokenCauseRef.current = a.cause.summary
      // 介入警戒はフック側でサイレン＋読み上げ済み
      // 読み上げは変動（mover）とデスク急変のみ
      if (a.label !== '介入警戒' && !speechHaltedRef.current) {
        announceAnomalyPanel({
          pairLabel: a.pairLabel,
          direction: a.dir,
          label: a.label,
          pips: a.pips,
          movePct: a.movePct,
          windowMin: a.kind === 'mover' ? MOVE_BARS : undefined,
          summary: a.cause.summary,
          confidence: a.cause.confidence,
          kind: a.kind,
          phase: 'start',
        })
      }
    }
    if (a.pairId === pairId) {
      setShockReport({
        dir: a.dir,
        pips: a.pips,
        label: a.label,
        cause: a.cause,
        until: a.huntUntilMs,
      })
    }
  }

  function dismissAnomaly(opts?: { stopVoice?: boolean }) {
    if (opts?.stopVoice !== false) endAnomalyPanelSpeech()
    anomalySpokenIdRef.current = null
    anomalySpokenCauseRef.current = null
    setDeskAnomaly(null)
  }

  useDeskAnomalyWatch({
    enabled: shockAlert,
    events,
    headlines,
    onAnomaly: presentAnomaly,
  })

  deskAnomalyRef.current = deskAnomaly

  // Boost: on anomaly, refetch news/calendar immediately and every ~8s (60s hunt).
  useEffect(() => {
    if (!deskAnomaly) return
    if (deskAnomaly.label === '介入警戒') return
    let cancelled = false
    async function boostFetch() {
      try {
        const [cal, head, xposts] = await Promise.all([
          fetchCalendarBundle().catch(() => null),
          fetchHeadlines().catch(() => null),
          fetchXHeadlines().catch(() => null),
        ])
        if (cancelled) return
        if (cal) {
          setEvents(applyStatPrints(cal.events, headlinesRef.current))
          setCalFetchedAt(cal.fetchedAt)
          setCalSource(cal.source)
        }
        if (head || xposts) {
          setHeadlines((prev) => {
            const rss = head ?? prev.filter((h) => !h.source?.startsWith('X'))
            const x = xposts ?? prev.filter((h) => h.source?.startsWith('X'))
            return mergeDeskHeadlines(x, rss)
          })
        }
      } catch {
        /* keep last good */
      }
    }
    void boostFetch()
    const id = window.setInterval(() => void boostFetch(), ANOMALY_BOOST_POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [deskAnomaly?.id])

  // Re-hunt reason while the window is open (news/calendar refresh).
  useEffect(() => {
    if (!deskAnomaly) return
    if (Date.now() > deskAnomaly.huntUntilMs) {
      dismissAnomaly({ stopVoice: false })
      return
    }
    const applyCause = (cause: DeskAnomaly['cause']) => {
      setDeskAnomaly((prev) =>
        prev && prev.id === deskAnomaly.id ? { ...prev, cause } : prev,
      )
      if (
        deskAnomaly.label !== '介入警戒' &&
        deskAnomaly.kind !== 'related' &&
        !speechHaltedRef.current &&
        cause.summary &&
        cause.summary !== anomalySpokenCauseRef.current
      ) {
        anomalySpokenCauseRef.current = cause.summary
        // 変動は初回のみ読み上げ。原因更新は画面のみ。
        if (deskAnomaly.kind !== 'mover') {
          announceAnomalyPanel({
            pairLabel: deskAnomaly.pairLabel,
            direction: deskAnomaly.dir,
            label: deskAnomaly.label,
            pips: deskAnomaly.pips,
            summary: cause.summary,
            confidence: cause.confidence,
            kind: deskAnomaly.kind,
            phase: 'update',
          })
        }
      }
    }
    if (learnedShockId.current !== deskAnomaly.id) {
      learnedShockId.current = deskAnomaly.id
      learnFromHeadlines(headlines, Date.now() / 1000)
    }
    if (deskAnomaly.kind === 'mover') {
      const link = contextWatch?.links.find(
        (l) => l.id === deskAnomaly.pairId,
      )
      if (!link) return
      applyCause(
        investigateContextAnomaly({
          link,
          kind: 'mover',
          events,
          headlines,
        }),
      )
      return
    }
    const hit: ShockHit = {
      direction: deskAnomaly.dir,
      pips: deskAnomaly.pips,
      windowSec: deskAnomaly.label === '10分' ? 600 : 60,
      label: deskAnomaly.label,
      price: 0,
      thresholdPips: deskAnomaly.label === '10分' ? 50 : 20,
    }
    applyCause(
      investigateAnomalyCause({
        hit,
        events,
        headlines,
      }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, headlines])

  // Desk shocks only: occasional hunt re-read. Movers speak once at start.
  useEffect(() => {
    if (!deskAnomaly || !shockAlert) return
    if (deskAnomaly.label === '介入警戒') return
    if (deskAnomaly.kind === 'related' || deskAnomaly.kind === 'mover') return
    const id = window.setInterval(() => {
      const cur = deskAnomalyRef.current
      if (!cur || Date.now() > cur.huntUntilMs) return
      if (cur.label === '介入警戒') return
      if (cur.kind === 'related' || cur.kind === 'mover') return
      if (speechHaltedRef.current) return
      announceAnomalyPanel({
        pairLabel: cur.pairLabel,
        direction: cur.dir,
        label: cur.label,
        pips: cur.pips,
        summary: cur.cause.summary,
        confidence: cur.cause.confidence,
        kind: cur.kind,
        phase: 'searching',
      })
    }, 18_000)
    return () => window.clearInterval(id)
  }, [deskAnomaly?.id, shockAlert])

  // Expire hunt panel; let any in-flight hunt speech finish.
  useEffect(() => {
    if (!deskAnomaly) return
    const left = deskAnomaly.huntUntilMs - Date.now()
    if (left <= 0) {
      dismissAnomaly({ stopVoice: false })
      return
    }
    const id = window.setTimeout(
      () => dismissAnomaly({ stopVoice: false }),
      left,
    )
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deskAnomaly?.id, deskAnomaly?.huntUntilMs])

  const contextQuotes = useContextQuotes()

  // CI live-data meta freshness (Pages/raw branch health).
  useEffect(() => {
    let cancelled = false
    async function loadMeta() {
      try {
        const res = await fetch(liveMetaUrl())
        if (!res.ok) throw new Error(`meta ${res.status}`)
        const data = (await res.json()) as LiveMeta
        if (cancelled) return
        setLiveMeta(data)
        if (Number.isFinite(data.fetchedAt)) setMetaFetchedAtSec(data.fetchedAt)
      } catch {
        /* keep last good meta */
      }
    }
    void loadMeta()
    const id = window.setInterval(() => void loadMeta(), 60_000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [])

  // 1s tick: M1 bar second counter under rates + quote freshness.
  useEffect(() => {
    const id = window.setInterval(() => setFreshClock(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function loadCalendar(initial = false) {
      if (initial) setNewsError(null)
      try {
        const cal = await fetchCalendarBundle()
        if (cancelled) return
        setEvents(applyStatPrints(cal.events, headlinesRef.current))
        setCalFetchedAt(cal.fetchedAt)
        setCalSource(cal.source)
      } catch (e) {
        if (cancelled) return
        setNewsError(e instanceof Error ? e.message : 'ニュース取得失敗')
      }
    }
    const rssRef: { current: Headline[] } = { current: [] }
    const xRef: { current: Headline[] } = { current: [] }
    let headInflight = false
    async function loadHeadlines(initial = false) {
      if (headInflight) return
      headInflight = true
      try {
        // Paint RSS/live snapshot first — do not wait on flaky FxEmbed.
        const rss = await fetchHeadlines().catch(() => null)
        if (cancelled) return
        if (rss) {
          rssRef.current = rss
          const early = mergeDeskHeadlines(xRef.current, rss)
          if (early.length) {
            headlinesRef.current = early
            setHeadlines(early)
            setNewsError(null)
            if (initial) setNewsLoading(false)
          }
        }
        const xposts = await fetchXHeadlines().catch(() => null)
        if (cancelled) return
        if (xposts) xRef.current = xposts
        const merged = mergeDeskHeadlines(xRef.current, rssRef.current)
        if (merged.length) {
          headlinesRef.current = merged
          setHeadlines(merged)
          setNewsError(null)
        } else if (!rssRef.current.length) {
          setNewsError((prev) => prev ?? 'ヘッドライン取得失敗')
        }
      } finally {
        headInflight = false
        if (initial && !cancelled) setNewsLoading(false)
      }
    }
    let officialInflight = false
    async function loadOfficial() {
      if (officialInflight) return
      if (areOfficialXCooling()) return
      officialInflight = true
      try {
        const xposts = await fetchOfficialXHeadlines().catch(() => null)
        if (cancelled || !xposts) return
        xRef.current = xposts
        const merged = mergeDeskHeadlines(xRef.current, rssRef.current)
        if (!merged.length) return
        headlinesRef.current = merged
        setHeadlines(merged)
      } finally {
        officialInflight = false
      }
    }
    let squawkInflight = false
    async function loadSquawk() {
      if (squawkInflight) return
      squawkInflight = true
      try {
        const xposts = await fetchSquawkXHeadlines().catch(() => null)
        if (cancelled || !xposts) return
        xRef.current = xposts
        const merged = mergeDeskHeadlines(xRef.current, rssRef.current)
        if (!merged.length) return
        headlinesRef.current = merged
        setHeadlines(merged)
      } finally {
        squawkInflight = false
      }
    }
    void loadCalendar(true)
    void loadHeadlines(true)
    void loadOfficial()
    void loadSquawk()
    // Reuters / Bloomberg / Nikkei plus RSS: every 5s.
    const headId = window.setInterval(() => void loadHeadlines(false), 5_000)
    // Trump / Bessent: every 1s, so a new post is on the band inside 5s.
    const officialId = window.setInterval(() => void loadOfficial(), 1_000)
    // Squawk wires, on their own timer so a slow RSS fetch cannot hold them.
    const squawkId = window.setInterval(() => void loadSquawk(), 5_000)
    // Calendar actuals: poll ~45s; force refresh when NY equity close rolls the day.
    let lastCalClock = Date.now()
    const calId = window.setInterval(() => {
      const now = Date.now()
      const rolled = crossedNyClose(lastCalClock, now)
      lastCalClock = now
      void loadCalendar(rolled)
    }, 45_000)
    return () => {
      cancelled = true
      window.clearInterval(headId)
      window.clearInterval(officialId)
      window.clearInterval(squawkId)
      window.clearInterval(calId)
    }
  }, [])

  // Xの指標結果を、ヘッドライン更新のたびに本日の指標へ書き戻す。
  useEffect(() => {
    if (!headlines.length) return
    setEvents((prev) => {
      const next = applyStatPrints(prev, headlines)
      const same =
        next.length === prev.length &&
        next.every((e, i) => e.actual === prev[i]?.actual)
      return same ? prev : next
    })
  }, [headlines])

  const [brain, setBrain] = useState<BrainState>(() => loadBrain())
  const [journal, setJournal] = useState<JournalEntry[]>(() => loadJournal())
  const lastJournaledTradeId = useRef<string | null>(
    [...loadJournal()]
      .reverse()
      .find((e) => e.kind === 'trade' && e.trade)?.trade?.id ?? null,
  )
  const lastJournaledBrainVer = useRef<number>(
    [...loadJournal()].reverse().find((e) => e.kind === 'learn')
      ? loadBrain().policy.version
      : 0,
  )

  const atrPipsLive = useMemo(() => {
    if (candles.length < 30) return 0
    const window = candles.length > 200 ? candles.slice(-200) : candles
    const a = atr(window, 14)
    const lastA = a[a.length - 1]?.value
    if (!(lastA != null && lastA > 0)) return 0
    return Math.round((lastA / pair.pip) * 100) / 100
  }, [candles, pair.pip])

  const effectiveDisabled = useMemo(
    () => mergeDisabledSessions(stats.disabledSessions, brain.policy),
    [stats.disabledSessions, brain.policy],
  )

  // Live board only needs a recent window — full Nov archive is for markers/chart.
  const raw = useMemo(() => {
    const window = candles.length > 600 ? candles.slice(-500) : candles
    return evaluateSimple(
      window,
      pair,
      effectiveDisabled,
      // Desk pair locks (EURJPY/EURUSD/AUDJPY/GBPJPY); USDJPY keeps brain/SIMPLE.
      mergePeakPolicyForPair(brain.policy, pairId),
    )
  }, [candles, pair, pairId, effectiveDisabled, brain.policy])

  // Sticky entry offer: UT flip is 1-bar; keep pressable for 5 minutes.
  useEffect(() => {
    if (raw.action === 'BUY' || raw.action === 'SELL') {
      if (!raw.session) return
      stickyOfferRef.current = {
        action: raw.action,
        session: raw.session,
        sessionLabel: raw.sessionLabel,
        slPips: raw.slPips,
        tpPips: raw.tpPips,
        grade: raw.grade,
        prime: raw.prime,
        until: Date.now() + 5 * 60_000,
      }
      bumpSticky((n) => n + 1)
      return
    }
    const offer = stickyOfferRef.current
    if (offer && Date.now() > offer.until) {
      stickyOfferRef.current = null
      bumpSticky((n) => n + 1)
    }
  }, [raw])

  useEffect(() => {
    const id = window.setInterval(() => {
      const offer = stickyOfferRef.current
      if (offer && Date.now() > offer.until) {
        stickyOfferRef.current = null
        bumpSticky((n) => n + 1)
      }
    }, 15_000)
    return () => window.clearInterval(id)
  }, [])

  const stickyOffer =
    stickyOfferRef.current && Date.now() <= stickyOfferRef.current.until
      ? stickyOfferRef.current
      : null
  const entryAction =
    raw.action === 'BUY' || raw.action === 'SELL'
      ? raw.action
      : stickyOffer?.action ?? null
  const entrySession =
    raw.action === 'BUY' || raw.action === 'SELL'
      ? raw.session
      : stickyOffer?.session ?? null
  const dailyHalted = isDailyLossHalted(
    stats,
    brain.policy.dailyLossCapPips,
  )
  const dayNet = todayNetPips(stats)
  const weekRoll = useMemo(() => weekCompare(stats), [stats.closed.length])
  const newsBlockLabel = entryNewsBlock(events)
  const shockFrozen = shockReport != null
  const freshness: FreshStatus = useMemo(
    () =>
      evaluateFreshness({
        nowMs: freshClock,
        lastQuoteAtMs,
        metaFetchedAtSec,
      }),
    [freshClock, lastQuoteAtMs, metaFetchedAtSec],
  )
  const slipStatus = useMemo(() => evaluateSlip(stats), [stats.closed.length])
  const beTrigger = brain.policy.beTriggerPips
  const beLock = brain.policy.beLockPips
  const autoExitKey = useRef<string | null>(null)
  const beArmedRef = useRef(false)

  useEffect(() => {
    if (!freshness.blocksEntry) {
      staleAnnounced.current = false
      return
    }
    if (staleAnnounced.current || !voiceOn) return
    staleAnnounced.current = true
    speak(`レートが古いです。新規エントリーを停止しました`, { priority: 1 })
  }, [freshness.blocksEntry, freshness.level, voiceOn])

  useEffect(() => {
    try {
      localStorage.setItem('kehai-default-slip', slipInput)
    } catch {
      /* ignore */
    }
  }, [slipInput])

  // Tip ticks must not rebuild markers — only when a new bar opens
  const lastCandleTime = candles[candles.length - 1]?.time ?? 0

  const fusion = useMemo((): FusionConfluence | null => {
    if (pairId !== 'USDJPY' || timeframe !== '1m') return null
    if (candles.length < 120) return null
    return evaluateFusionConfluence(candles)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairId, timeframe, lastCandleTime, candles.length])

  const histSignals = useMemo(() => {
    // Extra bars for indicator warmup, then only emit after warmup.
    const need = 1400
    const slice = candles.length > need ? candles.slice(-need) : candles
    const warmup = 100
    const from =
      slice.length > warmup
        ? Math.max(HIST_FROM_UNIX, slice[warmup].time)
        : HIST_FROM_UNIX
    const recent = listHistoricalSignals(slice, pair, from)
    return mergeHistSignals(archiveSignals, recent)
    // candles read intentionally; invalidate on bar time / length only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archiveSignals, lastCandleTime, pair, candles.length])

  /** Live chart arrows = lab Donchian only (Peak 買い★ confuses vs 影). */
  const chartSignals = useMemo(() => {
    if (pairId !== 'USDJPY' || timeframe !== '1m') return []
    const nowSec = Math.floor(Date.now() / 1000)
    const done = candles.filter((c) => c.time + 60 <= nowSec)
    return labChartMarkers(done, getLabActiveSpec(), 48)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairId, timeframe, lastCandleTime, candles.length, labCore.delta])

  const histPerf = useMemo(() => {
    if (candles.length < 80 || histSignals.length === 0) return null
    return simulateHistTrades(candles, histSignals, pair)
  }, [candles, histSignals, pair])

  // Persist each real close into the learning journal (once per trade id).
  useEffect(() => {
    const last = stats.closed[stats.closed.length - 1]
    if (!last || last.id === lastJournaledTradeId.current) return
    lastJournaledTradeId.current = last.id
    setJournal(
      appendJournal({
        at: last.closedAt,
        kind: 'trade',
        text: journalTradeLine(last),
        trade: last,
        atrPips: atrPipsLive,
      }),
    )
  }, [stats.closed.length, atrPipsLive])

  // Self-learning: retrain Peak policy from outcomes + regime.
  useEffect(() => {
    const daily =
      histPerf && histPerf.days > 0 ? histPerf.netPips / histPerf.days : null
    const next = learn({
      stats,
      atrPips: atrPipsLive,
      histEvPips: histPerf?.evPips ?? null,
      histDailyPips: daily,
    })
    setBrain(next)
    if (
      next.policy.version !== lastJournaledBrainVer.current &&
      next.policy.lesson
    ) {
      lastJournaledBrainVer.current = next.policy.version
      const p = next.policy
      setJournal(
        appendJournal({
          at: p.updatedAt || Date.now(),
          kind: 'learn',
          text: `[${modeLabel(p.mode)}] ${p.lesson}`,
          mode: p.mode,
          lesson: p.lesson,
          rollingNet: p.rollingNet,
          atrPips: atrPipsLive,
          policy: {
            adxMin: p.adxMin,
            adxPrime: p.adxPrime,
            entryCooldownBars: p.entryCooldownBars,
            maxHoldBars: p.maxHoldBars,
            beTriggerPips: p.beTriggerPips,
            beLockPips: p.beLockPips,
            dailyLossCapPips: p.dailyLossCapPips,
            paused: p.paused,
            autoDisabledSessions: p.autoDisabledSessions,
          },
        }),
      )
    }
  }, [
    stats.closed.length,
    stats.disabledSessions.join(','),
    atrPipsLive,
    histPerf?.evPips,
    histPerf?.netPips,
    histPerf?.days,
  ])

  useEffect(() => {
    let cancelled = false
    async function scan() {
      setBookLoading(true)
      try {
        const res = await scanPeakBook(effectiveDisabled)
        if (!cancelled) setBook(res)
      } catch {
        if (!cancelled) setBook(null)
      } finally {
        if (!cancelled) setBookLoading(false)
      }
    }
    void scan()
    const id = window.setInterval(() => void scan(), 60_000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [stats.disabledSessions])

  const pairIdRef = useRef(pairId)
  const openRef = useRef(stats.open)
  const pairAutoVolRef = useRef(pairAutoVol)
  pairIdRef.current = pairId
  openRef.current = stats.open
  pairAutoVolRef.current = pairAutoVol

  // Desk strength board (replaces Peak 1–5 UI).
  useEffect(() => {
    let cancelled = false
    async function scanStrength() {
      setDeskStrengthLoading(true)
      try {
        const res = await rankDeskStrength()
        if (cancelled) return
        setDeskStrengthCcy(res.currencies)
        setDeskStrengthPairs(res.pairs)
        const best =
          res.pairs.find((r) => !r.error && r.atrPips > 0) ?? null
        setVolBestId(best?.pairId ?? null)
        if (!pairAutoVolRef.current) return
        if (openRef.current) return
        const cur = pairIdRef.current
        if (!isDeskCorePair(cur) && best) {
          setPairId(best.pairId)
          return
        }
        const atrRanks: VolRankRow[] = res.pairs.map((r) => ({
          pairId: r.pairId,
          label: r.label,
          atrPips: r.atrPips,
          bars: r.bars,
          source: r.source,
          error: r.error,
        }))
        const next = pickVolRotation(cur, atrRanks)
        if (next && next !== cur) setPairId(next)
      } catch {
        /* keep current pair */
      } finally {
        if (!cancelled) setDeskStrengthLoading(false)
      }
    }
    void scanStrength()
    const id = window.setInterval(() => {
      void scanStrength()
    }, 20_000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [])

  // Context watch: oil/Nikkei/Dow/VIX/DXY/10Y/gold — only while related.
  useEffect(() => {
    let cancelled = false
    async function loadContext() {
      setContextLoading(true)
      try {
        const results = await Promise.all(
          CONTEXT_WATCH_IDS.map(async (id) => {
            try {
              const live = await fetchLiveCandles(id, '1m')
              return [id, live.candles] as const
            } catch {
              return [id, [] as Candle[]] as const
            }
          }),
        )
        if (cancelled) return
        const series: Partial<Record<PairId, Candle[]>> = {}
        for (const [id, bars] of results) series[id] = bars
        setContextSeries(series)

        let base = candles
        if (pairId !== 'USDJPY' || timeframe !== '1m' || candles.length < 80) {
          try {
            const uj = await fetchLiveCandles('USDJPY', '1m')
            base = uj.candles
          } catch {
            /* keep candles */
          }
        }
        if (cancelled) return
        const watch = evaluateContextWatch(
          base,
          series,
          contextActiveRef.current,
          contextMoverRef.current,
        )
        contextActiveRef.current = new Set(watch.activeIds)
        contextMoverRef.current = new Set(watch.moverIds)
        setContextWatch(watch)
      } catch {
        if (!cancelled) setContextWatch(null)
      } finally {
        if (!cancelled) setContextLoading(false)
      }
    }
    void loadContext()
    // Keep related M1 series fresh (quotes poll faster separately).
    const id = window.setInterval(() => void loadContext(), 15_000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
    // Re-poll on pair/tf change; candle length only kicks first fill.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairId, timeframe])

  // Re-score correlation on each new USDJPY bar without refetching drivers.
  useEffect(() => {
    if (pairId !== 'USDJPY' || timeframe !== '1m') return
    if (candles.length < 80) return
    if (!CONTEXT_WATCH_IDS.some((id) => (contextSeries[id]?.length ?? 0) > 40))
      return
    const watch = evaluateContextWatch(
      candles,
      contextSeries,
      contextActiveRef.current,
      contextMoverRef.current,
    )
    contextActiveRef.current = new Set(watch.activeIds)
    contextMoverRef.current = new Set(watch.moverIds)
    setContextWatch(watch)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastCandleTime])

  // Mover appear → hunt + voice. Related = chart only (no speech / no panel).
  useEffect(() => {
    if (!shockAlert || !contextWatch) return
    for (const link of contextWatch.links) {
      if (link.active) {
        contextHuntSeenRef.current.add(`related:${link.id}`)
      } else {
        contextHuntSeenRef.current.delete(`related:${link.id}`)
      }
      if (link.mover) {
        const key = `mover:${link.id}`
        if (!contextHuntSeenRef.current.has(key)) {
          contextHuntSeenRef.current.add(key)
          presentAnomaly(
            buildContextAnomaly({
              link,
              kind: 'mover',
              events,
              headlines,
            }),
          )
        }
      } else {
        contextHuntSeenRef.current.delete(`mover:${link.id}`)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextWatch, shockAlert, events, headlines])

  const first = candles[0]
  const last = candles[candles.length - 1]
  const change = last && first ? last.close - first.close : 0
  const changePct = last && first ? (change / first.close) * 100 : 0
  const todayKey = jstKeyFromSec(Math.floor(freshClock / 1000))
  const todayBars = candles.filter((c) => jstKeyFromSec(c.time) === todayKey)
  const dayOpen = todayBars[0]?.open
  const dayChange =
    last && dayOpen != null && Number.isFinite(dayOpen) ? last.close - dayOpen : 0
  const dayChangePct =
    last && dayOpen != null && dayOpen !== 0 ? (dayChange / dayOpen) * 100 : 0
  const mid =
    livePrice != null && Number.isFinite(livePrice)
      ? livePrice
      : last
        ? last.close
        : NaN
  const liveBboTick =
    liveBid != null &&
    liveAsk != null &&
    Number.isFinite(liveBid) &&
    Number.isFinite(liveAsk) &&
    liveAsk > liveBid
      ? { bid: liveBid, ask: liveAsk }
      : null
  const board = Number.isFinite(mid)
    ? resolveBrokerBoard({
        mid,
        pip: pair.pip,
        // Prefer explicit proxy tick; else Swissquote/live bid-ask.
        broker: brokerTick ?? liveBboTick,
        pairId,
      })
    : null
  // Keep displayBidAsk path covered for tests / legacy; board is authoritative.
  const bbo = board
    ? {
        bid: board.bid,
        ask: board.ask,
        spreadPips: board.spreadPips,
        fromLive: board.source === 'broker',
      }
    : Number.isFinite(mid)
      ? displayBidAsk(mid, pair.pip, liveBid, liveAsk, pairId)
      : null
  const bidNum = bbo?.bid ?? NaN
  const askNum = bbo?.ask ?? NaN
  const liveSpread = bbo?.spreadPips ?? null
  const boardSource = board?.source ?? 'synthetic'
  const spreadWide = false
  const bid = Number.isFinite(bidNum) ? bidNum.toFixed(pair.digits) : '—'
  const ask = Number.isFinite(askNum) ? askNum.toFixed(pair.digits) : '—'
  const midText = Number.isFinite(mid) ? mid.toFixed(pair.digits) : '—'
  const gmoSpread = deskBoardSpreadPips(pairId)
  const spreadLabel = `${gmoSpread.toFixed(1)}p GMO`

  // Optional real broker board via local proxy (never embed API secrets).
  useEffect(() => {
    let cancelled = false
    async function pull() {
      const tick = await fetchBrokerBoardProxy(pairId)
      if (!cancelled) setBrokerTick(tick)
    }
    void pull()
    const id = window.setInterval(() => void pull(), 5_000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [pairId])

  const extraBlock =
    !isTradeablePair(pairId) || isContextOnly(pairId)
      ? '監視銘柄 · チャートのみ（エントリー不可）'
      : freshness.blocksEntry
        ? freshness.label
        : slipStatus.blocksEntry
          ? slipStatus.label
          : null
  const gateInput = {
    inPosition,
    dailyHalted,
    dayNet,
    paused: brain.policy.paused,
    pauseReason: brain.policy.pauseReason,
    extraBlock,
    shockFrozen,
    newsBlockLabel,
    spreadWide,
    liveSpread,
    hasEntryOffer:
      (!!entryAction && !!entrySession) ||
      deskPicks.some(
        (r) =>
          (r.action === 'BUY' || r.action === 'SELL') && r.session != null,
      ),
  }
  const { blockReason: entryBlockReason, canMarkEntry } =
    computeEntryGate(gateInput)

  const entryPickModel = useMemo(
    () =>
      buildEntryPickModel({
        deskRows: deskPicks,
        activePairId: pairId,
        chartOffer:
          entryAction && entrySession
            ? {
                side: entryAction,
                session: entrySession,
                sessionLabel:
                  stickyOffer?.sessionLabel ?? raw.sessionLabel ?? null,
                slPips:
                  stickyOffer?.slPips ?? raw.slPips ?? SIMPLE.slPips,
                tpPips:
                  stickyOffer?.tpPips ?? raw.tpPips ?? SIMPLE.tpPips,
                grade: stickyOffer?.grade ?? raw.grade,
                mid: Number.isFinite(mid) ? mid : null,
                quality: raw.quality,
              }
            : null,
        softAvoidPairs: brain.policy.softAvoidPairs ?? [],
        todayTradeCount: todayTradeCount(stats),
      }),
    [
      deskPicks,
      pairId,
      entryAction,
      entrySession,
      stickyOffer,
      raw.sessionLabel,
      raw.slPips,
      raw.tpPips,
      raw.grade,
      raw.quality,
      mid,
      brain.policy.softAvoidPairs,
      stats,
    ],
  )

  const peakSignal = useMemo(
    () => deriveBoardSignal(raw, gateInput),
    // gate fields listed explicitly for stable memo
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      raw,
      inPosition,
      dailyHalted,
      dayNet,
      brain.policy.paused,
      brain.policy.pauseReason,
      extraBlock,
      shockFrozen,
      newsBlockLabel,
      spreadWide,
      liveSpread,
      entryAction,
      entrySession,
    ],
  )

  /** USDJPY board = lab Donchian only — Peak UT/SSL board is retired. */
  const signal = useMemo(() => {
    if (pairId === 'USDJPY') {
      return labBoardSignal(labShadow.live, getLabActiveSpec())
    }
    return peakSignal
  }, [pairId, labShadow.live, labCore.delta, peakSignal])

  // 全サイン追跡: 押さなくても GO は仮想トレードとして最後まで追う（成績はエントリー不問）。
  useEffect(() => {
    const rows = deskPicks
      .filter((r) => !r.error && r.barTime != null)
      .map((r) => ({
        pairId: r.pairId,
        action: r.action,
        barTime: r.barTime ?? null,
        entryPrice: r.entryPrice,
        mid: r.mid,
        stopPrice: r.stopPrice,
        takeProfitPrice: r.takeProfitPrice,
        slPips: r.slPips,
        tpPips: r.tpPips,
        maxHold:
          getDeskPairProfile(r.pairId)?.maxHoldBars ?? SIMPLE.maxHoldBars,
        bars: r.barWindow ?? [],
      }))
    if (rows.length === 0) return
    setSigLedger((prev) => {
      const next = stepSigLedger(prev, rows)
      saveSigLedger(next)
      return next
    })
  }, [deskPicks])

  function discordTestFailure(
    results: { kind: string; ok: boolean; status?: number; error?: string }[],
  ): string {
    const bad = results.filter((x) => !x.ok)
    if (bad.length === 0) return 'Discordテスト失敗'
    const first = bad[0]!
    return `Discordテスト失敗（${bad.map((x) => x.kind).join(', ')}）\n${describeDiscordFailure(first)}`
  }

  async function testLabAlert() {
    announceLabSignal({
      side: 'SELL',
      sl: LAB_DONCHIAN_SPEC.sl,
      tp: LAB_DONCHIAN_SPEC.tp,
      beTrig: LAB_DONCHIAN_SPEC.beTrig,
      hold: LAB_DONCHIAN_SPEC.hold,
    })
    const r = await notifyDiscordLab(
      {
        side: 'SELL',
        ref: '160.500',
        stop: (160.5 + LAB_DONCHIAN_SPEC.sl * 0.01).toFixed(3),
        target: (160.5 - LAB_DONCHIAN_SPEC.tp * 0.01).toFixed(3),
        beTrigger: '160.400',
        beLock: '160.490',
        exitBy: '12:31',
        slPips: LAB_DONCHIAN_SPEC.sl,
        tpPips: LAB_DONCHIAN_SPEC.tp,
        beTrigPips: LAB_DONCHIAN_SPEC.beTrig,
        beLockPips: LAB_DONCHIAN_SPEC.beLock,
        holdMin: LAB_DONCHIAN_SPEC.hold,
        lagSec: labShadow.liveLagSec,
        test: true,
      },
      { force: true },
    )
    window.alert(
      r.ok
        ? 'ラボ通知テストOK（音声 + Discord）'
        : `ラボ通知テスト: Discord失敗\n${describeDiscordFailure(r)}`,
    )
  }

  // ラボ ドンチャン: サイン確定の数秒後に音声 + Discord（成行で1分以内が前提）。
  useEffect(() => {
    const pend = labShadow.live?.pending
    if (!pend) return
    if (labAlertedRef.current === pend.time) return
    const nowSec = Math.floor(Date.now() / 1000)
    const lag = nowSec - (pend.time + 60)
    labAlertedRef.current = pend.time
    if (lag > 90) return // 古いサインは鳴らさない
    const card = labOrderCard(pend.side, pend.refPrice, pend.time + 60)
    if (voiceOn) {
      announceLabSignal({
        side: pend.side,
        sl: LAB_DONCHIAN_SPEC.sl,
        tp: LAB_DONCHIAN_SPEC.tp,
        beTrig: LAB_DONCHIAN_SPEC.beTrig,
        hold: LAB_DONCHIAN_SPEC.hold,
      })
    }
    const jstHm = new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(card.exitBy * 1000))
    void notifyDiscordLab({
      side: pend.side,
      ref: card.ref.toFixed(3),
      stop: card.stop.toFixed(3),
      target: card.target.toFixed(3),
      beTrigger: card.beTrigger.toFixed(3),
      beLock: card.beLockPrice.toFixed(3),
      exitBy: jstHm,
      slPips: LAB_DONCHIAN_SPEC.sl,
      tpPips: LAB_DONCHIAN_SPEC.tp,
      beTrigPips: LAB_DONCHIAN_SPEC.beTrig,
      beLockPips: LAB_DONCHIAN_SPEC.beLock,
      holdMin: LAB_DONCHIAN_SPEC.hold,
      lagSec: labShadow.liveLagSec,
    })
  }, [labShadow.live?.pending, labShadow.liveLagSec, voiceOn])

  // ラボ待機: チャネル接近時のみ変化で1回（サイン中・保有中は出さない）。
  useEffect(() => {
    const live = labShadow.live
    if (!live || !voiceOn) return
    const sb = labStandby(live, LAB_DONCHIAN_SPEC)
    if (!sb) {
      labStandbyKeyRef.current = null
      return
    }
    const key = `${sb.side}:${sb.remainPips.toFixed(1)}`
    // Re-announce only when side flips or we newly enter the band (not every 0.1p tick).
    const sideKey = sb.side
    if (labStandbyKeyRef.current?.startsWith(`${sideKey}:`)) return
    labStandbyKeyRef.current = key
    announceLabStandby({ side: sb.side, remainPips: sb.remainPips })
  }, [labShadow.live, voiceOn])

  // Drop dismissals once the underlying action is gone / changed.
  useEffect(() => {
    if (dismissedSignals.size === 0) return
    const live = new Set(
      deskPicks
        .filter(
          (r) =>
            r.action === 'BUY' ||
            r.action === 'SELL' ||
            r.action === 'READY_BUY' ||
            r.action === 'READY_SELL',
        )
        .map((r) => `${r.pairId}:${r.action}`),
    )
    if (raw.action === 'BUY' || raw.action === 'SELL') {
      live.add(`${pairId}:${raw.action}`)
    }
    let changed = false
    const next = new Set<string>()
    for (const k of dismissedSignals) {
      if (live.has(k)) next.add(k)
      else changed = true
    }
    if (changed) setDismissedSignals(next)
  }, [deskPicks, dismissedSignals, raw.action, pairId])

  function confirmEntryPick(
    opt: EntryPickOption,
    how: { auto?: boolean; switchChart?: boolean } = {},
  ) {
    if (!canMarkEntry || entryPickBusy) return
    setEntryPickBusy(true)
    try {
      const expected =
        opt.expectedEntry != null && Number.isFinite(opt.expectedEntry)
          ? opt.expectedEntry
          : opt.pairId === pairId
            ? opt.side === 'BUY'
              ? askNum
              : bidNum
            : NaN
      if (!Number.isFinite(expected)) {
        if (!how.auto) {
          window.alert('建値が取れません。しばらくしてから再度エントリーしてください')
        }
        return
      }
      if (how.switchChart && opt.pairId !== pairId) setPairId(opt.pairId)
      setStats((s) => {
        const next = openTrade(s, {
          session: opt.session,
          side: opt.side,
          expectedEntry: expected,
          pairId: opt.pairId,
          slPips: opt.slPips,
          tpPips: opt.tpPips,
        })
        if (next.open && next.open.id !== s.open?.id) {
          appendFill({
            tradeId: next.open.id,
            kind: 'ENTRY',
            pairId: opt.pairId,
            side: opt.side,
            session: opt.session,
            expectedPrice: expected,
            fillPrice: parsePriceInput(actualEntryInput) ?? undefined,
            source: how.auto ? 'auto' : 'manual',
            boardSource,
            boardSpreadPips: liveSpread ?? undefined,
            note:
              opt.linkedCount > 1
                ? `連動GOから選択 · ${opt.clusterLabels.join('+')}`
                : undefined,
          })
          setFillLogTick((n) => n + 1)
        }
        return next
      })
      setActualEntryInput('')
      setActualExitInput('')
      stickyOfferRef.current = null
      bumpSticky((n) => n + 1)
      setDismissedSignals((prev) => {
        const next = new Set(prev)
        next.add(signalKey(opt.pairId, opt.side))
        return next
      })
      setJournal(
        appendJournal({
          at: Date.now(),
          kind: 'note',
          text: `${how.auto ? '自動記録' : 'エントリー'} · ${opt.label} ${opt.side} · SL${opt.slPips}/TP${opt.tpPips}`,
        }),
      )
    } finally {
      setEntryPickBusy(false)
    }
  }

  function toggleAutoRecord() {
    setAutoRecord((v) => {
      const next = !v
      try {
        localStorage.setItem('kehai-auto-record', next ? '1' : '0')
      } catch {
        /* ignore */
      }
      return next
    })
  }

  function selectBoardPair(id: PairId) {
    setPairAutoVol(false)
    if (id !== pairId) setPairId(id)
  }

  /** ボードに出ているGOを手動でエントリー記録（自動記録OFF／見送り解除後用）. */
  function handleBoardEntry() {
    const shown = entryPickModel.options.filter(
      (o) => !dismissedSignals.has(signalKey(o.pairId, o.side)),
    )
    const opt = shown.find((o) => o.recommended) ?? shown[0]
    if (!opt) return
    if (!canMarkEntry) {
      window.alert(entryBlockReason || 'いまは新規エントリーできません')
      return
    }
    confirmEntryPick(opt)
  }

  function closeOpenAsOther(pnlPips: number, note: string) {
    const o = stats.open
    if (!o) return
    const openPair = getPair(o.pairId as PairId)
    const resolved = resolveManualClose({
      open: o,
      kind: 'OTHER',
      slipInput,
      actualEntryInput,
      actualExitInput,
      otherPnl: String(pnlPips),
      pip: openPair.pip,
    })
    if (!resolved.ok) {
      window.alert('決済の損益を確定できません')
      return
    }
    if (resolved.slipInputNext != null) setSlipInput(resolved.slipInputNext)
    const discordKind: DiscordExitKind =
      resolved.exit === 'TP' ? 'TP' : resolved.exit === 'SL' ? 'SL' : 'OTHER'
    discordExitForOpen(
      o,
      discordKind,
      resolved.pnlPips,
      resolved.actualExit ?? null,
      note,
    )
    setStats((s) => {
      const next = closeTradeWithSlip(s, {
        exit: resolved.exit,
        pnlPips: resolved.pnlPips,
        slipPips: resolved.slipPips,
        actualEntry: resolved.actualEntry,
        actualExit: resolved.actualExit,
      })
      appendFill({
        tradeId: o.id,
        kind: 'EXIT',
        pairId: o.pairId,
        side: o.side,
        session: o.session,
        expectedPrice: o.expectedEntry,
        fillPrice: resolved.actualExit,
        slipPips: resolved.slipPips,
        pnlPips: resolved.pnlPips,
        exit: resolved.exit,
        source: 'manual',
        boardSource,
        boardSpreadPips: liveSpread ?? undefined,
        note,
      })
      setFillLogTick((n) => n + 1)
      return next
    })
    setOtherPnl('')
    setActualEntryInput('')
    setActualExitInput('')
    setJournal(
      appendJournal({
        at: Date.now(),
        kind: 'note',
        text: `${note} · ${openPair.label} ${o.side} · ${resolved.pnlPips >= 0 ? '+' : ''}${resolved.pnlPips}p`,
      }),
    )
  }

  /** 決済（途中決済）: 含み±pipsで即記録。数値が取れないときだけ手入力. */
  function handleBoardExit() {
    const o = stats.open
    if (!o) {
      window.alert('決済する建玉がありません')
      return
    }
    let pnl = openPips
    if (pnl == null || !Number.isFinite(pnl)) {
      const raw = window.prompt('途中決済の損益ピプス（例: 3.5 / -2）', '')
      if (raw == null) return
      const n = Number(raw.trim())
      if (!Number.isFinite(n)) {
        window.alert('数値が読めません')
        return
      }
      pnl = n
    }
    closeOpenAsOther(pnl, '途中決済')
  }

  /** 取り消し: 建玉あり→成績に載せず破棄 / GO表示中→そのサインを見送り. */
  function handleBoardCancel() {
    if (stats.open) {
      if (
        !window.confirm(
          '参加中の建玉を取り消しますか？（成績には載せません）',
        )
      ) {
        return
      }
      setStats((s) => cancelOpen(s))
      setOtherPnl('')
      setActualEntryInput('')
      setActualExitInput('')
      setJournal(
        appendJournal({
          at: Date.now(),
          kind: 'note',
          text: '取り消し · 建玉記録なし',
        }),
      )
      return
    }
    if (entryBoard.phase === 'GO' && entryBoard.pairId && entryBoard.side) {
      const key = signalKey(entryBoard.pairId, entryBoard.side)
      setDismissedSignals((prev) => {
        const next = new Set(prev)
        next.add(key)
        return next
      })
    }
  }

  function discordExitForOpen(
    o: NonNullable<SessionStatsState['open']>,
    exit: DiscordExitKind,
    pnlPips: number,
    exitPrice: number | null,
    note?: string,
  ) {
    const openPair = getPair(o.pairId as PairId)
    const heldBars = Math.max(
      0,
      Math.round((Date.now() - o.openedAt) / 60_000),
    )
    void notifyDiscordExit({
      pairLabel: openPair.label,
      side: o.side,
      exit,
      pnlPips,
      entryPrice: o.expectedEntry,
      exitPrice,
      digits: openPair.digits,
      slPips: o.slPips ?? brain.policy.slPips,
      tpPips: o.tpPips ?? brain.policy.tpPips,
      heldBars,
      maxHoldBars: brain.policy.maxHoldBars || SIMPLE.maxHoldBars,
      sessionLabel: SESSION_PROFILES[o.session]?.labelJa ?? null,
      note,
    })
  }

  function handleClose(kind: 'TP' | 'SL' | 'OTHER') {
    const o = stats.open
    if (!o) return
    const resolved = resolveManualClose({
      open: o,
      kind,
      slipInput,
      actualEntryInput,
      actualExitInput,
      otherPnl,
      pip: getPair(o.pairId as PairId).pip,
    })
    if (!resolved.ok) return
    if (resolved.slipInputNext != null) setSlipInput(resolved.slipInputNext)
    const discordKind: DiscordExitKind =
      resolved.exit === 'TP' ? 'TP' : resolved.exit === 'SL' ? 'SL' : 'OTHER'
    discordExitForOpen(
      o,
      discordKind,
      resolved.pnlPips,
      resolved.actualExit ?? null,
      kind === 'OTHER' ? '手動決済' : undefined,
    )
    setStats((s) => {
      const next = closeTradeWithSlip(s, {
        exit: resolved.exit,
        pnlPips: resolved.pnlPips,
        slipPips: resolved.slipPips,
        actualEntry: resolved.actualEntry,
        actualExit: resolved.actualExit,
      })
      appendFill({
        tradeId: o.id,
        kind: 'EXIT',
        pairId: o.pairId,
        side: o.side,
        session: o.session,
        expectedPrice: o.expectedEntry,
        fillPrice: resolved.actualExit,
        slipPips: resolved.slipPips,
        pnlPips: resolved.pnlPips,
        exit: resolved.exit,
        source: 'manual',
        boardSource,
        boardSpreadPips: liveSpread ?? undefined,
      })
      setFillLogTick((n) => n + 1)
      return next
    })
    setOtherPnl('')
    setActualEntryInput('')
    setActualExitInput('')
  }

  function handleResetOpen() {
    setStats((s) => cancelOpen(s))
    setOtherPnl('')
    setActualEntryInput('')
    setActualExitInput('')
  }

  const openMatchesChart = stats.open?.pairId === pairId
  const openPairMeta = stats.open
    ? getPair(stats.open.pairId as PairId)
    : null
  // 銘柄切替で確認中でも参加中の±pipsを追う（チャート一致時は板、それ以外はデスクmid）
  const openPips = (() => {
    const o = stats.open
    if (!o || !openPairMeta) return null
    if (openMatchesChart) {
      return floatingOpenPips({
        side: o.side,
        expectedEntry: o.expectedEntry,
        bid: bidNum,
        ask: askNum,
        pip: openPairMeta.pip,
      })
    }
    const row = deskPicks.find((r) => r.pairId === o.pairId)
    if (row?.mid == null || !Number.isFinite(row.mid)) return null
    return floatingOpenPips({
      side: o.side,
      expectedEntry: o.expectedEntry,
      bid: row.mid,
      ask: row.mid,
      pip: openPairMeta.pip,
    })
  })()

  // Arm breakeven once floating favor hits trigger (stays armed for this trade).
  useEffect(() => {
    if (!stats.open) {
      beArmedRef.current = false
      return
    }
    if (openPips != null && openPips >= beTrigger) {
      beArmedRef.current = true
    }
  }, [openPips, stats.open?.id, beTrigger])

  const openLevels =
    stats.open && openMatchesChart && openPairMeta
      ? computeOpenLevels({
          side: stats.open.side,
          entry: stats.open.expectedEntry,
          slPips: stats.open.slPips ?? brain.policy.slPips,
          tpPips: stats.open.tpPips ?? brain.policy.tpPips,
          pip: openPairMeta.pip,
          beTriggerPips: beTrigger,
          beLockPips: beLock,
          openPips,
          beArmed: beArmedRef.current,
        })
      : null

  const boardOpenLevels =
    stats.open && openPairMeta
      ? computeOpenLevels({
          side: stats.open.side,
          entry: stats.open.expectedEntry,
          slPips: stats.open.slPips ?? brain.policy.slPips,
          tpPips: stats.open.tpPips ?? brain.policy.tpPips,
          pip: openPairMeta.pip,
          beTriggerPips: beTrigger,
          beLockPips: beLock,
          openPips,
          beArmed: beArmedRef.current,
        })
      : null

  const entryBoard = buildEntryBoard({
    deskRows: deskPicks,
    activePairId: pairId,
    open: stats.open
      ? {
          pairId: stats.open.pairId as PairId,
          side: stats.open.side,
          expectedEntry: stats.open.expectedEntry,
          slPips: stats.open.slPips ?? brain.policy.slPips,
          tpPips: stats.open.tpPips ?? brain.policy.tpPips,
          openedAt: stats.open.openedAt,
        }
      : null,
    openPips,
    openLevels: boardOpenLevels,
    maxHoldBars: brain.policy.maxHoldBars || SIMPLE.maxHoldBars,
    entryOptions: entryPickModel.options,
    dismissed: dismissedSignals,
    blockReason: entryBlockReason,
    canMarkEntry,
    nowMs: freshClock,
  })

  // 自動記録: 推奨GOが出たら選択なしでエントリー記録（取り消しは自立トレーダー欄）。
  useEffect(() => {
    if (!autoRecord || !canMarkEntry || entryPickBusy || stats.open) return
    const opt = entryPickModel.options.find(
      (o) =>
        o.recommended && !dismissedSignals.has(signalKey(o.pairId, o.side)),
    )
    if (!opt) return
    if (opt.expectedEntry == null || !Number.isFinite(opt.expectedEntry)) return
    confirmEntryPick(opt, { auto: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    autoRecord,
    canMarkEntry,
    entryPickBusy,
    stats.open?.id,
    entryPickModel,
    dismissedSignals,
  ])

  // Hard SL/TP (+ BE lock): never let floating PnL drift past risk.
  useEffect(() => {
    const o = stats.open
    if (!o || openPips == null) {
      autoExitKey.current = null
      return
    }
    const sl = Math.min(o.slPips ?? brain.policy.slPips, SIMPLE.maxLossPips)
    const tp = o.tpPips ?? brain.policy.tpPips
    const be = beArmedRef.current

    if (be && openPips <= beLock) {
      const key = `${o.id}-BE`
      if (autoExitKey.current === key) return
      autoExitKey.current = key
      const pnl = Math.round(beLock * 10) / 10
      if (voiceOn) speak(`建値ロック決済 プラス${pnl}ピップス`, { priority: 0 })
      discordExitForOpen(o, 'BE', pnl, null, '建値ロック決済')
      setStats((s) => {
        const next = closeTradeWithSlip(s, {
          exit: 'OTHER',
          pnlPips: pnl,
          slipPips: Math.max(0, Number(slipInput) || 0),
        })
        appendFill({
          tradeId: o.id,
          kind: 'EXIT',
          pairId: o.pairId,
          side: o.side,
          session: o.session,
          expectedPrice: o.expectedEntry,
          slipPips: Math.max(0, Number(slipInput) || 0),
          pnlPips: pnl,
          exit: 'OTHER',
          source: 'auto',
          boardSource,
          boardSpreadPips: liveSpread ?? undefined,
          note: 'BE lock',
        })
        setFillLogTick((n) => n + 1)
        return next
      })
      setOtherPnl('')
      return
    }
    if (!be && openPips <= -sl) {
      const key = `${o.id}-SL`
      if (autoExitKey.current === key) return
      autoExitKey.current = key
      if (voiceOn) speak(`自動損切 ${sl}ピップス`, { priority: 0 })
      handleClose('SL')
      return
    }
    if (openPips >= tp) {
      const key = `${o.id}-TP`
      if (autoExitKey.current === key) return
      autoExitKey.current = key
      if (voiceOn) speak(`自動利確 ${tp}ピップス`, { priority: 0 })
      handleClose('TP')
      return
    }

    // Max hold (1m bars → ms): force flat like hist sim
    const maxHold = brain.policy.maxHoldBars || SIMPLE.maxHoldBars
    const heldMs = Date.now() - o.openedAt
    if (heldMs >= maxHold * 60_000) {
      const key = `${o.id}-HOLD`
      if (autoExitKey.current === key) return
      autoExitKey.current = key
      const pnl = Math.max(
        -sl,
        Math.min(tp, Math.round(openPips * 10) / 10),
      )
      if (voiceOn) speak(`時間切れ決済 ${pnl}ピップス`, { priority: 0 })
      discordExitForOpen(
        o,
        'TIME',
        pnl,
        null,
        `時間切れ · 最大${maxHold}本`,
      )
      setStats((s) => {
        const next = closeTradeWithSlip(s, {
          exit: 'OTHER',
          pnlPips: pnl,
          slipPips: Math.max(0, Number(slipInput) || 0),
        })
        appendFill({
          tradeId: o.id,
          kind: 'EXIT',
          pairId: o.pairId,
          side: o.side,
          session: o.session,
          expectedPrice: o.expectedEntry,
          slipPips: Math.max(0, Number(slipInput) || 0),
          pnlPips: pnl,
          exit: 'OTHER',
          source: 'auto',
          boardSource,
          boardSpreadPips: liveSpread ?? undefined,
          note: 'max hold',
        })
        setFillLogTick((n) => n + 1)
        return next
      })
      setOtherPnl('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openPips, stats.open?.id, voiceOn, slipInput, lastCandleTime])

  // Peak Entry / READY — retired as live alerts (lab Donchian is the shipped path).
  useEffect(() => {
    if (!PEAK_LIVE_ALERTS) return
    if (!last || inPosition) return
    const action = raw.action
    if (action === 'WAIT') {
      lastEntryKey.current = 'WAIT'
      lastReadyKey.current = 'WAIT'
      return
    }
    if (action === 'BUY' || action === 'SELL') {
      if (lastEntryKey.current === action) return
      lastEntryKey.current = action
      lastReadyKey.current = action
      const side = action === 'BUY' ? 'BUY' : 'SELL'
      if (voiceOn) {
        announceEntry(side === 'BUY' ? 'LONG' : 'SHORT', midText, {
          sl: raw.slPips,
          tp: raw.tpPips,
          unit: unitLabel(pair),
          session: raw.sessionLabel ?? undefined,
          grade: raw.grade,
          prime: raw.prime,
          pairLabel: pair.label,
        })
      }
      deskSignalSeenRef.current.set(pair.id, action)
      void notifyDiscordGo({
        pairLabel: pair.label,
        side,
        price: midText,
        bid,
        ask,
        slPips: raw.slPips,
        tpPips: raw.tpPips,
        stopPrice: raw.stopPrice,
        takeProfitPrice: raw.takeProfitPrice,
        digits: pair.digits,
        grade: raw.grade,
        quality: raw.quality,
        prime: raw.prime,
        sizeHint: raw.sizeHint,
        sessionLabel: raw.sessionLabel,
        reason: raw.reason,
      })
      return
    }
    if (action === 'READY_BUY' || action === 'READY_SELL') {
      if (lastReadyKey.current === action) return
      lastReadyKey.current = action
      lastEntryKey.current = action
      const side = action === 'READY_BUY' ? 'BUY' : 'SELL'
      if (voiceOn) {
        announceReady(
          side,
          raw.trailDistancePips,
          raw.entryPrice,
          pair.digits,
          pair.label,
        )
      }
      deskSignalSeenRef.current.set(pair.id, action)
      const sideProg = side === 'BUY' ? raw.progress.buy : raw.progress.sell
      void notifyDiscordReady({
        pairLabel: pair.label,
        side,
        mid: midText,
        bid,
        ask,
        entryPrice: raw.entryPrice,
        trailPips: raw.trailDistancePips,
        digits: pair.digits,
        slPips: raw.slPips,
        tpPips: raw.tpPips,
        grade: raw.grade,
        quality: raw.quality,
        progressPct: sideProg.pct,
        missing: sideProg.missing,
        sessionLabel: raw.sessionLabel,
        reason: raw.reason,
      })
    }
  }, [
    last,
    midText,
    bid,
    ask,
    raw.action,
    raw.entryPrice,
    raw.grade,
    raw.prime,
    raw.quality,
    raw.sizeHint,
    raw.slPips,
    raw.tpPips,
    raw.stopPrice,
    raw.takeProfitPrice,
    raw.sessionLabel,
    raw.trailDistancePips,
    raw.reason,
    raw.progress.buy,
    raw.progress.sell,
    pair,
    voiceOn,
    inPosition,
  ])

  // Other desk pairs' Peak READY/GO — off in the shipped Donchian build.
  useEffect(() => {
    if (!PEAK_LIVE_ALERTS) return
    if (!deskPicks.length) return
    for (const row of deskPicks) {
      const action = row.action
      const prev = deskSignalSeenRef.current.get(row.pairId)
      if (action === 'WAIT') {
        deskSignalSeenRef.current.set(row.pairId, 'WAIT')
        continue
      }
      if (
        action !== 'READY_BUY' &&
        action !== 'READY_SELL' &&
        action !== 'BUY' &&
        action !== 'SELL'
      ) {
        continue
      }
      if (prev === action) continue
      deskSignalSeenRef.current.set(row.pairId, action)
      // Focused chart effect is faster — avoid double speak/Discord.
      if (row.pairId === pairId) continue
      if (inPosition && (action === 'BUY' || action === 'SELL')) continue

      const side =
        action === 'BUY' || action === 'READY_BUY' ? 'BUY' : 'SELL'
      const meta = getPair(row.pairId)
      const price =
        row.mid != null && Number.isFinite(row.mid)
          ? row.mid.toFixed(meta.digits)
          : '—'

      if (action === 'READY_BUY' || action === 'READY_SELL') {
        if (voiceOn) {
          announceReady(
            side,
            row.trailDistancePips,
            row.entryPrice,
            meta.digits,
            row.label,
          )
        }
        void notifyDiscordReady({
          pairLabel: row.label,
          side,
          mid: price,
          bid: price,
          ask: price,
          entryPrice: row.entryPrice,
          trailPips: row.trailDistancePips,
          digits: meta.digits,
          slPips: row.slPips,
          tpPips: row.tpPips,
          grade: row.grade,
          quality: row.quality,
          progressPct: row.progressPct,
          missing: [],
          sessionLabel: row.sessionLabel,
          reason: row.reason,
        })
        continue
      }

      if (voiceOn) {
        announceEntry(side === 'BUY' ? 'LONG' : 'SHORT', price, {
          sl: row.slPips,
          tp: row.tpPips,
          unit: unitLabel(meta),
          session: row.sessionLabel ?? undefined,
          grade: row.grade,
          pairLabel: row.label,
        })
      }
      void notifyDiscordGo({
        pairLabel: row.label,
        side,
        price,
        bid: price,
        ask: price,
        slPips: row.slPips,
        tpPips: row.tpPips,
        stopPrice: row.stopPrice,
        takeProfitPrice: row.takeProfitPrice,
        digits: meta.digits,
        grade: row.grade,
        quality: row.quality,
        prime: false,
        sizeHint: 1,
        sessionLabel: row.sessionLabel,
        reason: row.reason,
      })
    }
  }, [deskPicks, pairId, voiceOn, inPosition])

  // Chrome TTS often stalls after long runs / background tabs — nudge on return.
  useEffect(() => {
    if (!voiceOn) return
    const kick = () => {
      if (document.visibilityState === 'visible') nudgeSpeechEngine()
    }
    document.addEventListener('visibilitychange', kick)
    window.addEventListener('focus', kick)
    const id = window.setInterval(() => nudgeSpeechEngine(), 30_000)
    kick()
    return () => {
      document.removeEventListener('visibilitychange', kick)
      window.removeEventListener('focus', kick)
      window.clearInterval(id)
    }
  }, [voiceOn])

  // Stable 1-minute rate announce — do NOT restart on every tick/mid change.
  const rateSnapRef = useRef({
    bid,
    ask,
    midText,
    label: pair.label,
    pip: pair.pip,
    action: raw.action,
    rateVoice,
  })
  rateSnapRef.current = {
    bid,
    ask,
    midText,
    label: pair.label,
    pip: pair.pip,
    action: raw.action,
    rateVoice,
  }

  useEffect(() => {
    if (!voiceOn) return

    function priceAgo(msAgo: number): number | null {
      const hist = priceHistRef.current
      if (!hist.length) return null
      const target = Date.now() - msAgo
      let best: { t: number; price: number } | null = null
      for (const s of hist) {
        if (s.t <= target) best = s
        else break
      }
      if (best && target - best.t <= 20_000) return best.price
      if (!best && hist[0] && Math.abs(hist[0].t - target) <= 20_000) {
        return hist[0].price
      }
      return best?.price ?? null
    }

    const speakNow = () => {
      const snap = rateSnapRef.current
      if (!snap.rateVoice) return
      if (speechHaltedRef.current) return
      if (snap.bid === '—' || snap.ask === '—') return
      // 「間をとった中央値」=(売値+買値)/2 — prefer board mid over feed last.
      const midSpoken =
        midTextFromBidAsk(snap.bid, snap.ask, snap.midText) ?? snap.midText
      if (!Number.isFinite(Number(midSpoken))) return
      const now = Date.now()
      const minuteKey = Math.floor(now / 60_000)
      if (lastSpokenBar.current === minuteKey) return
      lastSpokenBar.current = minuteKey

      const cur = Number(midSpoken)
      const p1 = priceAgo(60_000)
      const p5 = priceAgo(5 * 60_000)
      const pips1m = p1 != null ? (cur - p1) / snap.pip : null
      const pips5m = p5 != null ? (cur - p5) / snap.pip : null

      const fiveKey = Math.floor(now / (5 * 60_000))
      const include5m = lastFiveSpoken.current !== fiveKey
      if (include5m) lastFiveSpoken.current = fiveKey

      // Rates only — signal is spoken on change elsewhere (never 待機).
      speakRate(snap.label, midSpoken, '', {
        bid: snap.bid,
        ask: snap.ask,
      }, {
        pips1m,
        pips5m,
        include5m,
      })
    }

    // Align to the next wall-clock minute, then every 60s.
    const delay = 60_000 - (Date.now() % 60_000)
    let intervalId: number | null = null
    const timeoutId = window.setTimeout(() => {
      speakNow()
      intervalId = window.setInterval(speakNow, 60_000)
    }, Math.min(delay, 60_000))
    return () => {
      window.clearTimeout(timeoutId)
      if (intervalId != null) window.clearInterval(intervalId)
    }
  }, [voiceOn])

  async function handleUnlockVoice() {
    unlockAudio()
    setVoiceOn(true)
    await requestNotifyPermission()
    const prefs = getVoicePrefs()
    setRateVoice(prefs.rateVoiceOn)
    setEntrySound(prefs.entrySoundOn)
    setNewsVoice(prefs.newsVoiceOn)
    setNewsVoiceOn(prefs.newsVoiceOn)
    setShockAlert(prefs.shockAlertOn)
    setShockAlertOn(prefs.shockAlertOn)
    setVolume(prefs.voiceVolume)
    setVoiceVolume(prefs.voiceVolume)
    briefDone.current = false
  }

  // 指標5分前・1分前・結果・要人・新着ニュースの読み上げ（20秒ごとに時刻チェック）
  useEffect(() => {
    if (!voiceOn || !newsVoice) return

    const tick = () => {
      const now = Date.now() / 1000

      const due = eventsDueSoon(events, now, 5 * 60, 3)
      for (const e of due) {
        if (warnedEvents.current.has(e.id)) continue
        warnedEvents.current.add(e.id)
        announceEventWarning(e, (e.time - now) / 60)
        setAlertIds((prev) => new Set(prev).add(e.id))
      }

      // 重要度4+ は1分前にも再アラート
      const urgent = eventsDueSoon(events, now, 60, 4)
      for (const e of urgent) {
        if (urgentWarned.current.has(e.id)) continue
        urgentWarned.current.add(e.id)
        announceEventWarning(e, (e.time - now) / 60, { urgent: true })
        setAlertIds((prev) => new Set(prev).add(e.id))
      }

      for (const e of events) {
        if (!e.actual) continue
        const key = `${e.id}|${e.actual}`
        if (spokenResults.current.has(key)) continue
        if (e.time < now - 2 * 3600 || e.time > now + 60) continue
        spokenResults.current.add(key)
        announceEventResult(e)
      }

      for (const e of events) {
        if (e.kind !== 'speech') continue
        if (e.importance < 3) continue
        if (spokenSpeeches.current.has(e.id)) continue
        const mins = (e.time - now) / 60
        if (mins > 60 || mins < -15) continue
        spokenSpeeches.current.add(e.id)
        announceSpeech(e, mins)
      }

      if (!briefDone.current && events.length > 0) {
        const upcoming = events
          .filter(
            (e) =>
              e.importance >= 4 &&
              e.time >= now - 60 &&
              e.time <= now + 6 * 3600,
          )
          .slice(0, 4)
        briefDone.current = true
        if (upcoming.length) {
          window.setTimeout(() => announceUpcomingBrief(upcoming), 2500)
        }
      }
    }

    tick()
    const id = window.setInterval(tick, 20_000)
    return () => window.clearInterval(id)
  }, [events, voiceOn, newsVoice])

  // 最新ニュースは読み上げ。重大はアラーム付き。初回も直近だけ拾う。
  useEffect(() => {
    if (!voiceOn || !newsVoice) return
    if (speechHaltedRef.current) return
    if (!headlines.length) return

    const nowSec = Date.now() / 1000
    const firstPass = spokenHeadlines.current.size === 0
    const candidates = firstPass
      ? headlines.filter((h) => h.time >= nowSec - 20 * 60)
      : headlines.filter(
          (h) =>
            !spokenHeadlines.current.has(h.id) &&
            h.time >= nowSec - 36 * 3600,
        )

    const ranked = [...candidates].sort((a, b) => {
      const ia = bandImportance(a.title)
      const ib = bandImportance(b.title)
      return ib - ia || b.time - a.time
    })

    // Voice: FX / 株 / AI. X squawk chatter still needs release/major weight.
    const speakable = ranked.filter((h) => {
      if (!isMarketVoiceHeadline(h.title)) return false
      const imp = bandImportance(h.title)
      if (isSquawkPost(h)) return imp >= 4
      return imp >= 2
    })

    // First open: at most 2 latest + any major in the recent window.
    const majors = speakable.filter((h) => bandImportance(h.title) >= 4)
    const normals = speakable.filter((h) => bandImportance(h.title) < 4)
    const toSpeak = firstPass
      ? [
          ...majors.slice(0, 2),
          ...normals
            .filter((h) => !majors.some((m) => m.id === h.id))
            .slice(0, 2),
        ].slice(0, 3)
      : speakable.slice(0, 4)

    for (const h of toSpeak) {
      const importance = bandImportance(h.title)
      void buildNewsSpeechBrief({
        title: h.title,
        summary: h.summary,
      }).then((brief) => {
        if (speechHaltedRef.current) return
        // Gate on original title (FX/株/AI); speak only the AI brief.
        announceHeadline(h.title, { importance, brief, summary: h.summary })
      })
    }

    if (firstPass) {
      for (const h of headlines) spokenHeadlines.current.add(h.id)
    } else {
      for (const h of candidates) spokenHeadlines.current.add(h.id)
    }
  }, [headlines, voiceOn, newsVoice])

  return (
    <div className={`app ${booted ? 'is-ready' : ''}`}>
      <div className="atmosphere" aria-hidden />
      <div className="tide" aria-hidden />

      {freshness.level !== 'ok' && freshness.level !== 'unknown' && (
        <div
          className={`fresh-top fresh-${freshness.level}`}
          role="status"
        >
          <strong>{freshness.label}</strong>
          <span>
            クォート {formatAgeSec(freshness.quoteAgeSec)}
            {metaFetchedAtSec != null
              ? ` · CI ${formatAgeSec(freshness.metaAgeSec)}`
              : ''}
            {liveMeta?.health?.usdjpyTickOk === false
              ? ' · USDJPY tick 失敗'
              : ''}
            {freshness.blocksEntry ? ' · 新規停止' : ' · 監視中'}
          </span>
        </div>
      )}

      {shockReport && (
        <div
          className={`shock-top ${shockReport.dir === 'UP' ? 'up' : 'down'}`}
          role="alert"
        >
          <div className="shock-top-main">
            <strong>
              急変調査 · {shockReport.dir === 'UP' ? '急騰' : '急落'}{' '}
              {shockReport.pips.toFixed(0)}p / {shockReport.label}
            </strong>
            <span className={`shock-conf conf-${shockReport.cause.confidence}`}>
              確度
              {shockReport.cause.confidence === 'high'
                ? '高'
                : shockReport.cause.confidence === 'medium'
                  ? '中'
                  : '低'}
            </span>
            <button
              type="button"
              className="shock-dismiss"
              aria-label="閉じる"
              onClick={() => setShockReport(null)}
            >
              ×
            </button>
          </div>
          <p className="shock-top-summary">{shockReport.cause.summary}</p>
          {shockReport.cause.details.length > 0 && (
            <ul className="shock-top-details">
              {shockReport.cause.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
          <p className="shock-top-ttl">約5分間トップに表示 · 手動で閉じることも可</p>
        </div>
      )}

      <header className="site-head">
        <div className="head-strip head-strip-speech" aria-label="要人発言帯">
          <p className="brand">FXプラス</p>
          <SpeechMarquee
            events={events}
            headlines={headlines}
            nowMs={freshClock}
          />
          <div className="head-clock" title="日本時間">
            <span>日本時間</span>
            <strong>{jstClock}</strong>
          </div>
        </div>
        <div className="head-strip head-strip-controls">
          <div className="desk-mode-toggle" role="group" aria-label="画面モード">
            <button
              type="button"
              className={deskMode === 'desk' ? 'active' : ''}
              onClick={() => {
                setDeskMode('desk')
                saveDeskMode('desk')
              }}
            >
              デスク
            </button>
            <button
              type="button"
              className={deskMode === 'lab' ? 'active' : ''}
              onClick={() => {
                setDeskMode('lab')
                saveDeskMode('lab')
              }}
            >
              ラボ
            </button>
          </div>
          <p className="tagline">
            自立トレーダー · {modeLabel(brain.policy.mode)} · ドル円ドンチャン
            SL{LAB_DONCHIAN_SPEC.sl}/TP{LAB_DONCHIAN_SPEC.tp}
          </p>
          <div className="controls" role="toolbar" aria-label="設定">
          <label className="control">
            <span>銘柄</span>
            <select
              value={pairId}
              onChange={(e) => {
                setPairAutoVol(false)
                // 確認のために銘柄を切っても建玉・参加記録は消さない（リセットは別ボタン）
                setPairId(e.target.value as PairId)
              }}
            >
              <optgroup label="FX（5銘柄デスク）">
                {DESK_CORE_IDS.map((id) => {
                  const p = getPair(id)
                  const rank = deskPicks.find((r) => r.pairId === id)
                  const atrTag =
                    rank && rank.atrPips > 0
                      ? ` · ATR ${rank.atrPips.toFixed(1)}`
                      : ''
                  const scoreTag =
                    rank && !rank.error
                      ? ` · 取${rank.pickScore.toFixed(0)}`
                      : ''
                  return (
                    <option key={p.id} value={p.id}>
                      {p.label}
                      {atrTag}
                      {scoreTag}
                      {volBestId === p.id ? ' ★' : ''}
                    </option>
                  )
                })}
              </optgroup>
              <optgroup label="監視（チャートのみ）">
                {CONTEXT_WATCH_IDS.map((id) => {
                  const p = getPair(id)
                  return (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  )
                })}
              </optgroup>
            </select>
          </label>
          <button
            type="button"
            className={`voice-btn${pairAutoVol ? ' active' : ''}`}
            title="既定は手動。ONで建玉なし時にATR優位ペアへ自動切替"
            onClick={() => setPairAutoVol((v) => !v)}
          >
            {pairAutoVol ? '自動切替ON' : '手動切替'}
          </button>

          <div className="segmented" role="group" aria-label="時間足">
            {TIMEFRAMES.filter((t) => t.id === '1m' || t.id === '5m').map((tf) => (
              <button
                key={tf.id}
                type="button"
                className={timeframe === tf.id ? 'active' : ''}
                onClick={() => setTimeframe(tf.id)}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <div className="segmented overlays" role="group" aria-label="表示">
            {OVERLAYS.map((o) => (
              <button
                key={o.id}
                type="button"
                className={overlays.includes(o.id) ? 'active' : ''}
                onClick={() =>
                  setOverlays((prev) =>
                    prev.includes(o.id)
                      ? prev.filter((x) => x !== o.id)
                      : [...prev, o.id],
                  )
                }
              >
                {o.label}
              </button>
            ))}
          </div>

          <div className="voice-controls" role="group" aria-label="ポジション">
            {inPosition && (
              <>
                <span
                  className={`voice-btn active open-pips ${
                    openPips != null && openPips >= 0 ? 'up' : 'down'
                  }`}
                  title={`建値 ${stats.open?.expectedEntry.toFixed(pair.digits) ?? '—'} · ${stats.open?.side ?? ''} · ${stats.open?.pairId ?? ''}`}
                >
                  建玉 {stats.open ? getPair(stats.open.pairId as PairId).label : ''}{' '}
                  {stats.open?.side}
                  {openPips != null
                    ? ` ${openPips >= 0 ? '+' : ''}${openPips.toFixed(1)}p`
                    : openMatchesChart
                      ? ''
                      : ' · 確認中'}
                </span>
                <button
                  type="button"
                  className="voice-btn"
                  onClick={() => handleClose('TP')}
                  title="利確として記録"
                >
                  利確
                </button>
                <button
                  type="button"
                  className="voice-btn"
                  onClick={() => handleClose('SL')}
                  title="損切として記録"
                >
                  損切
                </button>
                <button
                  type="button"
                  className="voice-btn"
                  onClick={handleResetOpen}
                  title="ブローカーで切ったあと建玉表示を消す（成績に載せない）"
                >
                  リセット
                </button>
              </>
            )}
            {!isVoiceUnlocked() && !voiceOn ? (
              <button
                type="button"
                className="voice-btn"
                onClick={() => void handleUnlockVoice()}
              >
                音声オン
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`voice-btn ${rateVoice ? 'active' : ''}`}
                  onClick={() => {
                    const n = !rateVoice
                    setRateVoice(n)
                    setRateVoiceOn(n)
                  }}
                  title="1分ごとのレート読み上げ"
                >
                  レート
                </button>
                <button
                  type="button"
                  className={`voice-btn ${entrySound ? 'active' : ''}`}
                  onClick={() => {
                    const n = !entrySound
                    setEntrySound(n)
                    setEntrySoundOn(n)
                    // 音OFF = 読み上げ即停止（再キューも止める）
                    if (!n) {
                      speechHaltedRef.current = true
                      stopSpeech()
                      setBriefSpeaking(false)
                    } else {
                      speechHaltedRef.current = false
                    }
                  }}
                  title="効果音。OFFで読み上げも即停止"
                >
                  音
                </button>
                <button
                  type="button"
                  className={`voice-btn ${newsVoice ? 'active' : ''}`}
                  onClick={() => {
                    const n = !newsVoice
                    setNewsVoice(n)
                    setNewsVoiceOn(n)
                  }}
                  title="指標・要人・ニュース読み上げ"
                >
                  指標
                </button>
                <button
                  type="button"
                  className={`voice-btn ${shockAlert ? 'active' : ''}`}
                  onClick={() => {
                    const n = !shockAlert
                    setShockAlert(n)
                    setShockAlertOn(n)
                  }}
                  title="1分20p / 10分50p の急変で警告音"
                >
                  急変
                </button>
                <button
                  type="button"
                  className={`voice-btn${briefSpeaking || isSpeechBusy() ? ' active' : ''}`}
                  title="注目指標まとめ（再生中にもう一度で停止）"
                  onClick={() => {
                    const now = Date.now() / 1000
                    const upcoming = events
                      .filter(
                        (e) =>
                          e.importance >= 3 &&
                          e.time >= now - 60 &&
                          e.time <= now + 8 * 3600,
                      )
                      .slice(0, 5)
                    const started = announceBriefNow(upcoming)
                    setBriefSpeaking(started)
                    if (started) {
                      window.setTimeout(() => {
                        if (!isSpeechBusy()) setBriefSpeaking(false)
                      }, 90_000)
                    }
                  }}
                >
                  {briefSpeaking ? '停止' : 'まとめ'}
                </button>
                <label
                  className="voice-volume"
                  title="読み上げ・警告音の音量（動かすとテスト音が鳴る）"
                >
                  <span>音量</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(volume * 100)}
                    aria-label="音量"
                    onChange={(e) => {
                      const v = Number(e.target.value) / 100
                      setVolume(v)
                      setVoiceVolume(v)
                    }}
                  />
                  <em>{Math.round(volume * 100)}</em>
                </label>
              </>
            )}
            <button
              type="button"
              className={`voice-btn ${discordOn ? 'active' : ''}${discordConfigured && !discordOn ? ' dim' : ''}`}
              title={
                discordConfigured
                  ? discordOn
                    ? `Discord通知オン · URL保存済み ${discordWebhookHint()}（このブラウザに記憶）。Shift+クリックでテスト · 右クリックで変更`
                    : `Discord通知オフ · URLは保存済み ${discordWebhookHint()}。クリックでON（再貼り付け不要）`
                  : 'Discord通知。初回だけWebhook URLを貼るとこのブラウザに記憶します'
              }
              onClick={(e) => {
                const prefs = getDiscordPrefs()
                if (e.shiftKey && prefs.configured) {
                  setDiscordOn(true)
                  setDiscordOnState(true)
                  setDiscordConfigured(true)
                  void notifyDiscordTest().then((r) => {
                    if (r.ok) {
                      window.alert('Discordテスト送信OK（準備/エントリー/利確/損切/時間/ラボ）')
                      return
                    }
                    window.alert(discordTestFailure(r.results))
                  })
                  return
                }
                if (!prefs.configured) {
                  const next = window.prompt(
                    'Discord Webhook URL（このブラウザに保存されます）',
                    '',
                  )
                  if (next == null) return
                  const trimmed = next.trim()
                  if (!trimmed || !isValidWebhookUrl(trimmed)) {
                    window.alert('Webhook URL の形式が違います')
                    return
                  }
                  if (!setDiscordWebhook(trimmed)) {
                    window.alert(
                      'Webhookをブラウザに保存できませんでした（ストレージ拒否）',
                    )
                    return
                  }
                  setDiscordConfigured(true)
                  setDiscordOnState(true)
                  void notifyDiscordTest().then((r) => {
                    window.alert(
                      r.ok
                        ? `Webhookをこのブラウザに記憶 · テストOK ${discordWebhookHint(trimmed)}`
                        : `Webhookは記憶しましたがテスト送信に失敗しました\n${discordTestFailure(r.results)}`,
                    )
                  })
                  return
                }
                // Configured: toggle only — never ask for URL again.
                // Turning ON always fires a smoke test so users see Discord immediately.
                const n = !discordOn
                setDiscordOn(n)
                setDiscordOnState(n)
                if (n) {
                  void notifyDiscordTest().then((r) => {
                    if (r.ok) {
                      window.alert('Discordテスト送信OK（準備/エントリー/利確/損切/時間/ラボ）')
                      return
                    }
                    window.alert(discordTestFailure(r.results))
                  })
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                const cur = getDiscordPrefs().webhook
                const next = window.prompt(
                  'Discord Webhook URL（このブラウザに記憶 / 空で削除）',
                  cur,
                )
                if (next == null) return
                const trimmed = next.trim()
                if (!setDiscordWebhook(trimmed)) {
                  window.alert(
                    trimmed
                      ? 'Webhookを保存できませんでした'
                      : 'Webhook削除に失敗しました',
                  )
                  return
                }
                if (trimmed && !isValidWebhookUrl(trimmed)) {
                  window.alert('Webhook URL の形式が違います（https://discord.com/api/webhooks/ID/TOKEN）')
                  return
                }
                if (!trimmed) {
                  setDiscordConfigured(false)
                  setDiscordOnState(false)
                } else {
                  setDiscordConfigured(true)
                  setDiscordOnState(true)
                  void notifyDiscordTest().then((r) => {
                    window.alert(
                      r.ok
                        ? `Webhook更新・記憶OK ${discordWebhookHint(trimmed)}`
                        : `Webhookは記憶しましたがテスト送信に失敗しました\n${discordTestFailure(r.results)}`,
                    )
                  })
                }
              }}
            >
              DC
            </button>
          </div>
          </div>
        </div>

        {/* rates | picks | WAIT+bid/ask | 本日の成績 + 自立トレーダー */}
        <div className="desk-strip" aria-label="デスク上段">
          <div className="desk-strip-fill" aria-label="主要5銘柄レート">
            <DeskRatesPanel activeId={pairId} onSelect={setPairId} />
          </div>
          <div className="desk-strip-picks">
            <DeskStrengthPanel
              currencies={deskStrengthCcy}
              pairs={deskStrengthPairs}
              activeId={pairId}
              onSelect={setPairId}
              loading={deskStrengthLoading}
            />
          </div>
          <div className="desk-strip-peak" aria-label="ドンチャンサイン板">
            <SimpleBoard
              signal={
                pairId === 'USDJPY'
                  ? signal
                  : {
                      ...signal,
                      action: 'WAIT',
                      label: '監視',
                      reason: 'ライブはドル円ドンチャンのみ · Peak無効',
                      track: 'lab',
                      readySide: null,
                      entryPrice: null,
                      stopPrice: null,
                      takeProfitPrice: null,
                      grade: '—',
                      slPips: 0,
                      tpPips: 0,
                    }
              }
              pair={pair}
              inPosition={inPosition}
              openPips={openPips}
              bid={bid}
              ask={ask}
              changeText={`${change >= 0 ? '+' : ''}${change.toFixed(pair.digits)} (${changePct >= 0 ? '+' : ''}${changePct.toFixed(3)}%)`}
              changeUp={change >= 0}
              dayChangeText={`${dayChange >= 0 ? '+' : ''}${dayChange.toFixed(pair.digits)} (${dayChangePct >= 0 ? '+' : ''}${dayChangePct.toFixed(3)}%)`}
              dayChangeUp={dayChange >= 0}
              spreadLabel={spreadLabel}
              barSeconds={
                TIMEFRAMES.find((t) => t.id === timeframe)?.seconds ?? 60
              }
              barElapsedSec={Math.floor(
                (freshClock / 1000) %
                  (TIMEFRAMES.find((t) => t.id === timeframe)?.seconds ?? 60),
              )}
              openLevels={
                openLevels
                  ? {
                      entry: openLevels.entry,
                      sl: openLevels.sl,
                      tp: openLevels.tp,
                      beArmed: openLevels.beArmed,
                      slPips: openLevels.slPips,
                      tpPips: openLevels.tpPips,
                    }
                  : null
              }
            />
          </div>
          <div className="desk-strip-score-row" aria-label="成績と学習">
            <div className="desk-strip-aux" aria-label="本日の成績">
              <DayReportPanel
                variant="hero"
                refreshKey={fillLogTick}
                heroNetPips={dayNet}
                heroTrades={todayTradeCount(stats)}
                system={rollupWindows(labShadow.trades, freshClock)}
                systemLabel="ラボ影"
                recentDays={dailyRollup(labShadow.trades, 7, freshClock)}
              />
              <div className="desk-aux-scroll">
                <SystemReportPanel
                  lab={labShadow.trades}
                  actualToday={dayNet}
                  actualTrades={todayTradeCount(stats)}
                  nowMs={freshClock}
                />
                <DayReportPanel variant="detail" refreshKey={fillLogTick}>
                  <SessionStatsPanel
                    embedded
                    stats={stats}
                    rangeDays={statsRange}
                    onRange={setStatsRange}
                    onToggleSession={(s) =>
                      setStats((st) => toggleSessionDisabled(st, s))
                    }
                    onDisableWeak={() => {
                      const since = statsRange
                        ? Date.now() - statsRange * 86400_000
                        : undefined
                      setStats((st) => disableWeakSessions(st, since))
                    }}
                    onEnableAll={() => setStats((st) => enableAllSessions(st))}
                    onClear={() => {
                      if (window.confirm('成績記録をすべて消しますか？')) {
                        setStats(clearSessionStats())
                      }
                    }}
                    onExportCsv={() => {
                      const blob = new Blob([exportStatsCsv(stats)], {
                        type: 'text/csv',
                      })
                      const url = URL.createObjectURL(blob)
                      const a = document.createElement('a')
                      a.href = url
                      a.download = `kehai-session-stats-${new Date().toISOString().slice(0, 10)}.csv`
                      a.click()
                      URL.revokeObjectURL(url)
                    }}
                    slipInput={slipInput}
                    onSlipInput={setSlipInput}
                    actualEntry={actualEntryInput}
                    onActualEntry={setActualEntryInput}
                    actualExit={actualExitInput}
                    onActualExit={setActualExitInput}
                    onClose={handleClose}
                    otherPnl={otherPnl}
                    onOtherPnl={setOtherPnl}
                  />
                </DayReportPanel>
                <DeskOpsPanel
                  entryBlock={entryBlockReason}
                  spreadPips={gmoSpread}
                  freshness={freshness}
                  slip={slipStatus}
                />
              </div>
            </div>
            <div className="desk-strip-learn" aria-label="自立トレーダー">
              <LearnPanel
                brain={brain}
                atrPips={atrPipsLive}
                journal={journal}
                week={weekRoll}
                board={entryBoard}
                labLive={labShadow.live}
                labLagSec={labShadow.liveLagSec}
                autoRecord={autoRecord}
                onToggleAuto={toggleAutoRecord}
                onSelectPair={selectBoardPair}
                onEntry={handleBoardEntry}
                onExit={handleBoardExit}
                onCancel={handleBoardCancel}
                onExportAll={() => {
                  downloadLearnExport(
                    buildLearnExport({ brain, journal, stats }),
                  )
                }}
                onImportAll={(data) => {
                  saveBrain(data.brain)
                  setBrain(data.brain)
                  saveJournal(data.journal)
                  setJournal(data.journal)
                  saveSessionStats(data.stats)
                  setStats(data.stats)
                  lastJournaledTradeId.current = null
                  lastJournaledBrainVer.current =
                    data.brain.policy.version || 0
                  setFillLogTick((n) => n + 1)
                  window.alert(
                    `書き出し (${data.exportedAt.slice(0, 10)}) を読み込みました`,
                  )
                }}
                onAddNote={(text) => {
                  setJournal(
                    appendJournal({
                      at: Date.now(),
                      kind: 'note',
                      text,
                    }),
                  )
                }}
                onReset={() => {
                  if (
                    window.confirm(
                      '自立トレーダーの学習状態をリセットしますか？（成績記録は残ります）',
                    )
                  ) {
                    const fresh = defaultBrain()
                    saveBrain(fresh)
                    setBrain(fresh)
                    lastJournaledBrainVer.current = 0
                  }
                }}
                onClearJournal={() => {
                  if (window.confirm('学習ジャーナルをすべて消しますか？')) {
                    clearJournal()
                    setJournal([])
                    lastJournaledTradeId.current = null
                  }
                }}
              />
            </div>
          </div>
        </div>
      </header>

      <main className="workspace">
        <section className="hero-chart">
          <div className="hero-chart-row">
            <LatestNewsBox
              headlines={headlines}
              loading={newsLoading}
              error={newsError}
              nowMs={freshClock}
            />
            <div className="main-chart-slot">
              {candles.length >= 30 ? (
                <ErrorBoundary>
                  <PriceChart
                    key={pairId}
                    candles={candles}
                    pair={pair}
                    overlays={overlays}
                    barSeconds={
                      TIMEFRAMES.find((t) => t.id === timeframe)?.seconds ?? 60
                    }
                    signalParams={{
                      utKey: raw.utKey,
                      utAtr: raw.utAtr,
                      sslLen: raw.sslLen,
                    }}
                    histSignals={chartSignals}
                    openLevels={
                      openLevels
                        ? {
                            entry: openLevels.entry,
                            sl: openLevels.sl,
                            tp: openLevels.tp,
                            side: openLevels.side,
                          }
                        : null
                    }
                  />
                </ErrorBoundary>
              ) : (
                <p className="sample-note" style={{ padding: '1.2rem' }}>
                  {liveLoading ? 'チャート読み込み中…' : '足データ待ち…'}
                </p>
              )}
            </div>
            <CalendarFocusPanel
              events={events}
              nowMs={freshClock}
              loading={newsLoading}
              fetchedAt={calFetchedAt}
              source={calSource}
              anomaly={deskAnomaly}
              onDismissAnomaly={dismissAnomaly}
            />
          </div>
        </section>

        <aside className="side-rail side-rail-related" aria-label="関連チャート">
          <div className="side-scroll side-scroll-related">
            <ContextCharts
              links={contextWatch?.links ?? []}
              series={contextSeries}
              quotes={contextQuotes}
              loading={contextLoading}
              activeId={pairId}
              onSelect={(id) => {
                setPairAutoVol(false)
                setPairId(id)
              }}
            />
            {deskMode === 'lab' && (
              <>
                <p className="lab-banner">{labProductBanner()}</p>
                <LabFleetPanel />
                <LabShadowPanel
                  trades={labShadow.trades}
                  live={labShadow.live}
                  snapshotAgeSec={labShadow.snapshotAgeSec}
                  liveLagSec={labShadow.liveLagSec}
                  liveSource={labShadow.liveSource}
                  error={labShadow.error}
                  nowMs={freshClock}
                  manual={labManual}
                  journal={labJournal}
                  learn={labLearnState}
                  core={labCore}
                  syncBusy={labSyncBusy}
                  syncStatus={labSyncStatus}
                  syncMeta={labSyncMeta}
                  onTestAlert={() => void testLabAlert()}
                  onAck={(entry) => {
                    setLabManual((prev) => {
                      const next = [
                        ...prev.filter((x) => x.signalTime !== entry.signalTime),
                        entry,
                      ]
                      saveLabManual(next)
                      return next
                    })
                  }}
                  onJournalEntry={(t) => {
                    setLabJournal((prev) => {
                      const next = upsertLabJournal(prev, t)
                      saveLabJournal(next)
                      return next
                    })
                  }}
                  onJournalClose={(id, exit) => {
                    setLabJournal((prev) => {
                      const next = closeLabJournalTrade(prev, id, exit)
                      saveLabJournal(next)
                      return next
                    })
                  }}
                  onAcceptShadow={(s) => {
                    setLabJournal((prev) => {
                      const next = acceptShadowProposal(prev, s)
                      saveLabJournal(next)
                      return next
                    })
                  }}
                  onSyncNow={() => void runLabCloudSync('手動同期')}
                  onImportBundle={(b) => {
                    applyLabBundle(b)
                    setLabSyncStatus(`ファイル読込 · 履歴${b.journal.length}本`)
                  }}
                  onExportBundle={exportLabBundle}
                  onSyncKeyChange={() => {
                    setLabSyncStatus(
                      loadSyncKey()
                        ? '同期キーを保存しました · 「今すぐ同期」で送受信'
                        : '同期キーを削除しました',
                    )
                  }}
                />
                <FusionPanel fusion={fusion} />
                <BookPanel
                  book={book}
                  loading={bookLoading}
                  activePair={pairId}
                  onSelectPair={setPairId}
                />
                <HistPerformancePanel summary={histPerf} />
              </>
            )}
          </div>
        </aside>
      </main>
    </div>
  )
}
