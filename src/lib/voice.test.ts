import { describe, expect, it } from 'vitest'
import {
  forSpeech,
  formatPipsChange,
  getVoiceVolume,
  midTextFromBidAsk,
  scoreAnnouncerVoice,
  setVoiceVolume,
  splitSpeechChunks,
  stopSpeech,
} from './voice'

function fakeVoice(
  partial: Partial<SpeechSynthesisVoice> & Pick<SpeechSynthesisVoice, 'name' | 'lang'>,
): SpeechSynthesisVoice {
  return {
    default: false,
    localService: false,
    voiceURI: partial.name,
    ...partial,
  } as SpeechSynthesisVoice
}

describe('voice helpers', () => {
  it('speaks pair names in Japanese', () => {
    expect(forSpeech('USD/JPY 159.5')).toContain('ドル円')
    expect(forSpeech('1.2%')).toContain('パーセント')
  })

  it('clamps and stores volume', () => {
    setVoiceVolume(1.5)
    expect(getVoiceVolume()).toBe(1)
    setVoiceVolume(-1)
    expect(getVoiceVolume()).toBe(0)
    setVoiceVolume(0.4)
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

  it('formats rate change without 前からで cutoff phrasing', () => {
    expect(formatPipsChange(1.2, '直近1分')).toBe('直近1分は、プラス1.2ピプス')
    expect(formatPipsChange(-0.01, '直近1分')).toBe('直近1分は、ほぼ変わらず')
    expect(formatPipsChange(12, '直近5分')).toBe('直近5分は、プラス12ピプス')
  })

  it('builds mid text as the bid/ask midpoint', () => {
    expect(midTextFromBidAsk('149.500', '149.520')).toBe('149.510')
    expect(midTextFromBidAsk('1.08500', '1.08520')).toBe('1.08510')
    expect(midTextFromBidAsk('—', '—', '150.000')).toBe('150.000')
  })

  it('scores neural / news-desk Japanese voices above Google', () => {
    const neural = fakeVoice({
      name: 'Microsoft Nanami Online (Natural) - Japanese (Japan)',
      lang: 'ja-JP',
      localService: false,
    })
    const male = fakeVoice({
      name: 'Otoya',
      lang: 'ja-JP',
      localService: true,
    })
    const google = fakeVoice({
      name: 'Google 日本語',
      lang: 'ja-JP',
      localService: false,
    })
    const en = fakeVoice({ name: 'Google US English', lang: 'en-US' })
    expect(scoreAnnouncerVoice(neural)).toBeGreaterThan(
      scoreAnnouncerVoice(google),
    )
    expect(scoreAnnouncerVoice(male)).toBeGreaterThan(
      scoreAnnouncerVoice(google),
    )
    expect(scoreAnnouncerVoice(en)).toBeLessThan(0)
  })
})
