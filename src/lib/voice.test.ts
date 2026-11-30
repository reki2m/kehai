import { describe, expect, it } from 'vitest'
import { forSpeech, getVoiceVolume, setVoiceVolume, stopSpeech } from './voice'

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
})
