/**
 * Status system (Operator Dashboard spec §3): one system across every
 * screen. Every state pairs a shape with a text label; color never carries
 * meaning alone. Normal is grey — color is reserved for abnormal states.
 *
 * Deterministic-criticality mapping used until the probabilistic risk
 * module is enabled: risk high → Elevated, elevated → Watch, low → Normal.
 */

import type { RiskLevel } from './types'

export type StatusState = 'elevated' | 'watch' | 'normal' | 'abstained'

const STATE_META: Record<
  StatusState,
  { label: string; shape: string }
> = {
  elevated: { label: 'Elevated', shape: '▲' },
  watch: { label: 'Watch', shape: '◆' },
  normal: { label: 'Normal', shape: '●' },
  abstained: { label: 'Abstained', shape: '■' },
}

export function StatusBadge({
  state,
  shapeOnly = false,
}: {
  state: StatusState
  shapeOnly?: boolean
}) {
  const meta = STATE_META[state]
  return (
    <span className={`status-badge status-${state}`}>
      <span className="status-shape" aria-hidden="true">
        {meta.shape}
      </span>
      {!shapeOnly && meta.label}
    </span>
  )
}

/** Deterministic assessment → spec status state. */
export function statusFromRisk(riskLevel: RiskLevel): StatusState {
  if (riskLevel === 'high') return 'elevated'
  if (riskLevel === 'elevated') return 'watch'
  return 'normal'
}
