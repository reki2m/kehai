import { describe, expect, it } from 'vitest'
import {
  cleanHeadlineForSpeech,
  forSpeech,
  formatPipsChange,
  getVoiceVolume,
  isMajorNewsImportance,
  midTextFromBidAsk,
  setVoiceVolume,
  splitSpeechChunks,
  stopSpeech,
} from './voice'

describe('voice helpers', () => {
  it('speaks pair names in Japanese', () => {
    expect(forSpeech('USD/JPY 159.5')).toContain('ドル円')
    expect(forSpeech('1.2%')).toContain('パーセント')
  })

  it('clamps and stores volume', () => {
    setVoiceVolume(1.5, { preview: false })
    expect(getVoiceVolume()).toBe(1)
    setVoiceVolume(-1, { preview: false })
    expect(getVoiceVolume()).toBe(0)
    setVoiceVolume(0.4, { preview: false })
    expect(getVoiceVolume()).toBe(0.4)
  })

  it('stopSpeech does not throw without synthesis', () => {
    expect(() => stopSpeech()).not.toThrow()
  })

  it('splits long Japanese speech into short chunks', () => {
    const long =
      '変動警告。ナスダック、変動で急落、約2。原因候補。要人発言の影響が疑われます。引き続き原因を探しています。' +
      '関連市場の急変も同時に起きています。ポジションと流動性に注意してください。'
    const chunks = splitSpeechChunks(long, 40)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.join('')).toBe(long.replace(/\s+/g, ' ').trim())
    expect(chunks.every((c) => c.length <= 60)).toBe(true)
  })

  it('formats rate change with pauses so 1分 and pips do not glue', () => {
    expect(formatPipsChange(1.2, '直近1分')).toBe('直近1分。プラス、1てん2ピプス')
    expect(formatPipsChange(7.2, '直近1分')).toBe('直近1分。プラス、7てん2ピプス')
    expect(formatPipsChange(-0.01, '直近1分')).toBe('直近1分。ほぼ変わらず')
    expect(formatPipsChange(12, '直近5分')).toBe('直近5分。プラス、12ピプス')
    expect(formatPipsChange(-3.5, '直近5分')).toBe(
      '直近5分。マイナス、3てん5ピプス',
    )
  })

  it('builds mid text as the bid/ask midpoint', () => {
    expect(midTextFromBidAsk('149.500', '149.520')).toBe('149.510')
    expect(midTextFromBidAsk('1.08500', '1.08520')).toBe('1.08510')
    expect(midTextFromBidAsk('—', '—', '150.000')).toBe('150.000')
  })

  it('strips wire labels before speaking headlines', () => {
    expect(cleanHeadlineForSpeech('ForexLive · US CPI rises 0.3%')).not.toMatch(
      /ForexLive/i,
    )
    expect(cleanHeadlineForSpeech('Investing · 米CPI発表')).not.toMatch(
      /Investing/i,
    )
    expect(cleanHeadlineForSpeech('FJ · Oil inventories draw')).not.toMatch(
      /^FJ/,
    )
  })

  it('treats importance 4+ as major news for alarm', () => {
    expect(isMajorNewsImportance(3)).toBe(false)
    expect(isMajorNewsImportance(4)).toBe(true)
    expect(isMajorNewsImportance(5)).toBe(true)
  })

  it('does not keep 以下略 in cleaned headlines for speech', () => {
    const long =
      'ドル円が急伸し、米金利上昇とリスクオンの流れが重なったとの見方が広がっているが詳細は省略されがち'
    expect(cleanHeadlineForSpeech(long)).not.toMatch(/以下略/)
  })
})
