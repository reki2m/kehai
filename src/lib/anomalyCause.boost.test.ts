import { describe, expect, it } from 'vitest'
import {
  ANOMALY_HUNT_MS,
  investigateContextAnomaly,
} from './anomalyCause'
import type { ContextLink } from './contextWatch'
import type { Headline } from './newsFeed'

function link(partial: Partial<ContextLink> & Pick<ContextLink, 'id'>): ContextLink {
  return {
    label: partial.id,
    corr: 0.2,
    absCorr: 0.2,
    active: false,
    mover: true,
    changePct: -0.8,
    movePct: 0.9,
    usdjpyPips: 12,
    reason: '短期急変',
    sample: 40,
    ...partial,
  }
}

describe('boosted mover hunt', () => {
  it('keeps hunt window at 60 seconds', () => {
    expect(ANOMALY_HUNT_MS).toBe(60_000)
  })

  it('matches driver-specific headlines within the boost window', () => {
    const nowSec = Date.now() / 1000
    const headlines: Headline[] = [
      {
        id: '1',
        time: nowSec - 10 * 60,
        title: 'Reuters · OPECが減産を検討、原油価格が急騰',
        kind: 'headline',
        source: 'Reuters',
        importance: 4,
      },
      {
        id: '2',
        time: nowSec - 30 * 60,
        title: '欧州株が小幅高',
        kind: 'headline',
        source: 'Investing',
        importance: 2,
      },
    ]
    const cause = investigateContextAnomaly({
      link: link({ id: 'USOIL' }),
      kind: 'mover',
      events: [],
      headlines,
      nowSec,
    })
    expect(cause.sourceKind).toBe('headline')
    expect(cause.confidence === 'high' || cause.confidence === 'medium').toBe(
      true,
    )
    expect(cause.summary).toMatch(/原油|OPEC|減産/)
  })
})
