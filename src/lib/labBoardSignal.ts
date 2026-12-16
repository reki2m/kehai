/**
 * Map lab Donchian live state → SimpleBoard signal.
 * Replaces Peak UT/SSL WAIT board on USDJPY so the desk is Donchian-only.
 */

import { buildEntryProgress } from './entryProgress'
import {
  LAB_DONCHIAN_SPEC,
  labStandby,
  type DonchianRun,
  type DonchianSpec,
} from './labDonchian'
import type { SimpleSignal } from './simpleSignal'

function emptyProgress() {
  return buildEntryProgress({
    filtersOk: false,
    windowOk: false,
    newsOk: false,
    spreadOk: false,
    edgeOk: false,
    atrFloorOk: false,
    sslLong: false,
    sslShort: false,
    adxOk: false,
    diLong: false,
    diShort: false,
    wtAgreeLong: false,
    wtAgreeShort: false,
    rsiLongOk: false,
    rsiShortOk: false,
    htfLong: false,
    htfShort: false,
    nearTrail: false,
    utFlipLong: false,
    utFlipShort: false,
    requireDi: false,
    requireWt: false,
    requireRsi: false,
    requireHtf: false,
  })
}

function base(partial: Partial<SimpleSignal> & Pick<SimpleSignal, 'action' | 'label' | 'reason'>): SimpleSignal {
  const sl = LAB_DONCHIAN_SPEC.sl
  const tp = LAB_DONCHIAN_SPEC.tp
  const pip = LAB_DONCHIAN_SPEC.pip
  return {
    session: null,
    sessionLabel: null,
    spreadPips: LAB_DONCHIAN_SPEC.spreadPips,
    stopDistance: sl * pip,
    takeProfitDistance: tp * pip,
    slPips: sl,
    tpPips: tp,
    utFlip: false,
    sslSide: 'flat',
    filtersOk: true,
    trailDistancePips: null,
    trailPrice: null,
    entryPrice: null,
    stopPrice: null,
    takeProfitPrice: null,
    readySide: null,
    grade: '—',
    quality: 0,
    prime: false,
    track: 'lab',
    sizeHint: 1,
    layers: [],
    progress: emptyProgress(),
    utKey: 0,
    utAtr: 0,
    sslLen: 0,
    holdExitBy: null,
    holdMin: null,
    ...partial,
  }
}

function hhmmJst(sec: number): string {
  return new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(sec * 1000))
}

/** Board-facing signal for USDJPY lab Donchian (never Peak). */
export function labBoardSignal(
  live: DonchianRun | null,
  spec: DonchianSpec = LAB_DONCHIAN_SPEC,
): SimpleSignal {
  if (!live) {
    return base({
      action: 'WAIT',
      label: '待機',
      reason: 'ドル円フィード取得中',
    })
  }

  if (live.open) {
    const side = live.open.side
    const holdExitBy = live.open.entryTime + spec.hold * 60
    return base({
      action: side,
      label: side === 'BUY' ? '買い保有' : '売り保有',
      reason:
        `影ポジ · 残${live.open.barsLeft}本 · ${live.open.beArmed ? 'BE済' : 'BE未'} · ` +
        `${live.open.floatingPips >= 0 ? '+' : ''}${live.open.floatingPips}p · ` +
        `${hhmmJst(holdExitBy)}まで（${spec.hold}分）`,
      entryPrice: live.open.entry,
      stopPrice: live.open.stop,
      takeProfitPrice: live.open.target,
      readySide: side,
      grade: 'A',
      quality: 80,
      prime: true,
      slPips: spec.sl,
      tpPips: spec.tp,
      holdExitBy,
      holdMin: spec.hold,
    })
  }

  if (live.pending) {
    const side = live.pending.side
    return base({
      action: side,
      label: side === 'BUY' ? '買いサイン' : '売りサイン',
      reason: `次足始値で影エントリー · 目安 ${live.pending.refPrice.toFixed(3)}`,
      entryPrice: live.pending.refPrice,
      stopPrice: live.pending.stop,
      takeProfitPrice: live.pending.target,
      readySide: side,
      grade: 'A',
      quality: 85,
      prime: true,
      slPips: spec.sl,
      tpPips: spec.tp,
    })
  }

  const sb = labStandby(live, spec)
  if (sb) {
    const side = sb.side
    return base({
      action: side === 'BUY' ? 'READY_BUY' : 'READY_SELL',
      label: side === 'BUY' ? '買い接近' : '売り接近',
      reason: `チャネルまで残り ${sb.remainPips.toFixed(1)}p（待機帯 ${spec.standbyPips}p）`,
      readySide: side,
      grade: 'B',
      quality: 60,
    })
  }

  const st = live.status
  if (!st.atrOk || !st.hourOk || !st.sessionOk) {
    const miss = [
      !st.atrOk ? `ATR<${spec.atrMin}` : null,
      !st.hourOk ? '除外UTC時' : null,
      !st.sessionOk ? '時間外' : null,
    ].filter(Boolean)
    return base({
      action: 'WAIT',
      label: 'ゲート待ち',
      reason: miss.join(' · ') || '条件待ち',
      filtersOk: false,
    })
  }

  const nearer =
    st.toBuyPips != null && st.toSellPips != null
      ? st.toBuyPips <= st.toSellPips
        ? { side: 'BUY' as const, p: st.toBuyPips }
        : { side: 'SELL' as const, p: st.toSellPips }
      : null

  return base({
    action: 'WAIT',
    label: '監視',
    reason: nearer
      ? `ドンチャン · ${nearer.side === 'BUY' ? '買い' : '売り'}まで ${nearer.p.toFixed(1)}p · ATR ${st.atrPips?.toFixed(2) ?? '—'}p`
      : `ドンチャン監視 · ATR ${st.atrPips?.toFixed(2) ?? '—'}p`,
  })
}
