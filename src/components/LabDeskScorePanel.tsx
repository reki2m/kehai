import { buildLabDeskScorecard } from '../lib/labDeskScore'

/** Visible system + logic readiness score (structural, not live PnL). */
export function LabDeskScorePanel() {
  const s = buildLabDeskScorecard()
  return (
    <div className="lab-desk-score" aria-label="システムとロジックの完成度">
      <p className="lab-note lab-desk-score-line">
        <strong>{s.summaryLine}</strong>
        {s.overall >= 95 ? ' · 95点台到達' : ' · 改善余地あり'}
      </p>
      <div className="lab-desk-score-cols">
        <div>
          <p className="lab-note">システム {s.system}</p>
          <ul>
            {s.systemItems.map((i) => (
              <li key={i.id} title={i.detail}>
                {i.label} {i.points}/{i.max}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="lab-note">ロジック {s.logic}</p>
          <ul>
            {s.logicItems.map((i) => (
              <li key={i.id} title={i.detail}>
                {i.label} {i.points}/{i.max}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
