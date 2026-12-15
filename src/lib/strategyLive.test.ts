import { describe, expect, it } from 'vitest'
import {
  LIVE_STRATEGY,
  LIVE_STRATEGY_LABEL,
  PEAK_LIVE_ALERTS,
  liveStrategySummary,
} from './strategyLive'
import { LAB_DONCHIAN_SPEC } from './labDonchian'

describe('strategyLive', () => {
  it('ships lab Donchian as the live strategy with Peak alerts off', () => {
    expect(LIVE_STRATEGY).toBe('lab-donchian-usdjpy')
    expect(PEAK_LIVE_ALERTS).toBe(false)
    expect(LIVE_STRATEGY_LABEL).toContain('ドンチャン')
    expect(liveStrategySummary()).toContain(`N${LAB_DONCHIAN_SPEC.n}`)
    expect(liveStrategySummary()).toContain(`SL${LAB_DONCHIAN_SPEC.sl}`)
  })
})
