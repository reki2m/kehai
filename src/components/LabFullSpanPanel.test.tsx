import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LabFullSpanPanel } from './LabFullSpanPanel'

describe('LabFullSpanPanel', () => {
  it('shows 2020-26 summary and yearly strip', () => {
    // Fixed JST March (not seasonal Aug)
    const html = renderToStaticMarkup(
      <LabFullSpanPanel nowMs={Date.UTC(2026, 2, 10, 6, 0, 0)} />,
    )
    expect(html).toContain('2020から2026の検証学習')
    expect(html).toContain('2020-26検証')
    expect(html).toContain('今月(3月)は通常帯')
    expect(html).toContain('年次月平均')
  })
})
