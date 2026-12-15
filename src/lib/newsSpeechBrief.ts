/**
 * News → short speech brief (fact + market outcome).
 * TTS never reads the full wire dump; it speaks an auto-summary only.
 */

import { translateHeadlineLive } from './jaMachine'
import { stripNewsUrls, translateHeadline } from './jaHeadline'

/** Mirror voice.cleanHeadlineForSpeech without importing voice (avoid cycles). */
function cleanForBrief(title: string): string {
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

export interface NewsSpeechBrief {
  /** What happened (1 short clause). */
  fact: string
  /** What it likely means for FX / risk. */
  outcome: string
  /** Speak body without the 重大/注目 tag. */
  line: string
}

const MAX_FACT = 70

/** Cut on sentence / clause boundary — never mid-phrase with 「以下略」. */
export function compressNewsFact(text: string, maxChars = MAX_FACT): string {
  let s = stripNewsUrls(text)
    .replace(/\s+/g, ' ')
    .replace(/[…\.．]{2,}/g, '。')
    .trim()
  if (!s) return ''

  // Prefer first sentence.
  const sentence = s.split(/(?<=[。．！？!?])\s*/u)[0]?.trim() ?? s
  s = sentence || s

  if (s.length <= maxChars) {
    return s.replace(/[。．]$/u, '')
  }

  // Cut at last clause mark inside the budget.
  const slice = s.slice(0, maxChars)
  const marks = [...slice.matchAll(/[、，,；;：:・]/gu)]
  const last = marks.length ? marks[marks.length - 1]!.index : -1
  if (last != null && last >= Math.floor(maxChars * 0.45)) {
    return slice.slice(0, last).trim()
  }
  // Fall back to last whitespace / kana boundary.
  const soft = slice.replace(/\s+\S*$/u, '').trim()
  return (soft.length >= 24 ? soft : slice.trim()).replace(/[、，,]$/u, '')
}

type Bias = 'usd_bull' | 'usd_bear' | 'risk_on' | 'risk_off' | 'neutral'

function detectBias(text: string): Bias {
  const t = text.normalize('NFKC')

  const hawk =
    /利上げ|タカ派|予想を上回|上振れ|インフレ加速|強い雇用|雇用が強い|ホットなCPI|CPI上昇|PCE上昇|金利上昇|利回り上昇|ドル高|円安|関税強化|制裁強化/i.test(
      t,
    )
  const dove =
    /利下げ|ハト派|予想を下回|下振れ|インフレ鈍化|弱い雇用|雇用が弱い|失業|景気後退|金利低下|利回り低下|ドル安|円高|緩和/i.test(
      t,
    )
  const riskOff =
    /リスクオフ|急落|暴落|地政|戦争|侵攻|制裁|懸念|警戒|VIX上昇|株安|売り浴び|危機|デフォルト|破綻/i.test(
      t,
    )
  const riskOn =
    /リスクオン|急騰|大幅高|株高|買い戻し|合意|停戦|好調|需要増|AI需要|半導体需要/i.test(
      t,
    )

  // Macro data direction often dominates risk tone for FX.
  if (hawk && !dove) return 'usd_bull'
  if (dove && !hawk) return 'usd_bear'
  if (riskOff && !riskOn) return 'risk_off'
  if (riskOn && !riskOff) return 'risk_on'
  if (hawk && dove) return 'neutral'
  return 'neutral'
}

/** Concise 「結果どうなるか」 for USDJPY / risk desk. */
export function inferNewsOutcome(text: string): string {
  const t = text.normalize('NFKC')
  const bias = detectBias(t)

  // Equity / AI tape without clear FX hawk/dove.
  if (
    bias === 'risk_on' ||
    (/エヌビディア|NVIDIA|半導体|生成AI|ナスダック|日経|ダウ/i.test(t) &&
      /高|上昇|急騰|需要/i.test(t))
  ) {
    if (bias === 'usd_bear') {
      return '結果、ドル安・円高圧力でドル円は下がりやすい'
    }
    return '結果、リスクオン寄りでドル円は上がりやすい'
  }
  if (
    bias === 'risk_off' ||
    (/VIX|株安|急落|地政|戦争|制裁/i.test(t) && /上昇|悪化|拡大|強化/i.test(t))
  ) {
    return '結果、リスクオフ・円買い寄りでドル円は下がりやすい'
  }

  if (bias === 'usd_bull') return '結果、ドル高圧力でドル円は上がりやすい'
  if (bias === 'usd_bear') return '結果、ドル安・円高圧力でドル円は下がりやすい'
  if (/据え置き|予想どおり|変わらず|小動き/i.test(t)) {
    return '結果、方向感は薄く様子見'
  }
  return '結果、ドル円は材料出尽くしで様子見'
}

function pickSourceText(title: string, summary?: string): string {
  const t = title.trim()
  const s = (summary ?? '').trim()
  if (!s) return t
  // Prefer blurb when it adds substance beyond the title.
  if (s.length >= 20 && s !== t && !t.startsWith(s.slice(0, 16))) {
    return `${t}。${s}`
  }
  return t
}

/** Sync brief from already-Japanese (or mixed) text. */
export function buildNewsSpeechBriefSync(input: {
  title: string
  summary?: string
}): NewsSpeechBrief {
  const raw = pickSourceText(input.title, input.summary)
  const cleaned = cleanForBrief(raw)
  const fact = compressNewsFact(cleaned)
  const outcome = inferNewsOutcome(`${cleaned} ${input.summary ?? ''}`)
  const line = fact ? `${fact}。${outcome}` : outcome
  return { fact, outcome, line }
}

/** Translate then summarize — the AI/auto layer before TTS. */
export async function buildNewsSpeechBrief(input: {
  title: string
  summary?: string
}): Promise<NewsSpeechBrief> {
  const jaTitle = await translateHeadlineLive(input.title)
  const jaSummary = input.summary
    ? await translateHeadlineLive(input.summary)
    : undefined
  return buildNewsSpeechBriefSync({ title: jaTitle, summary: jaSummary })
}
