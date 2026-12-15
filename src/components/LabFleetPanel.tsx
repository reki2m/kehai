import {
  labProductionFleet,
  labResearchFleet,
  type LabFleetSpec,
} from '../lib/labPairFleet'

function holdLine(s: LabFleetSpec): string {
  const h = s.holdout
  return `holdout ${h.from}〜 · 月次平均 ${h.meanMonthNet > 0 ? '+' : ''}${h.meanMonthNet}p · 勝月 ${(h.posMonthPct * 100).toFixed(0)}% · 最悪 ${h.worstMonthNet}p`
}

function FleetRow({ s }: { s: LabFleetSpec }) {
  return (
    <li className={s.status === 'production' ? 'up' : ''}>
      <strong>
        {s.status === 'production' ? '本番' : '研究'} · {s.label}
      </strong>
      <span>{s.paramsSummary}</span>
      <span>{holdLine(s)}</span>
      <span>{s.note}</span>
      {s.gateReasons.length > 0 && (
        <span className="down">不合格: {s.gateReasons.join(' · ')}</span>
      )}
    </li>
  )
}

/** Production lab strategies vs research quarantine (holdout 2025-01+ gate). */
export function LabFleetPanel() {
  const prod = labProductionFleet()
  const research = labResearchFleet()
  return (
    <div className="lab-fleet" aria-label="ラボ銘柄フリート">
      <p className="lab-note">
        holdout合格のみ本番掲載（2025-01〜）: 月次平均≥40p · 勝月≥60% · 最悪月&gt;−200p ·
        不合格は研究隔離
      </p>
      <p className="lab-note">本番 {prod.length} · 研究 {research.length}</p>
      <ul className="lab-fleet-list" aria-label="本番">
        {prod.map((s) => (
          <FleetRow key={s.id} s={s} />
        ))}
      </ul>
      <ul className="lab-fleet-list lab-fleet-research" aria-label="研究">
        {research.map((s) => (
          <FleetRow key={s.id} s={s} />
        ))}
      </ul>
    </div>
  )
}
