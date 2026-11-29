/**
 * Status system (Operator Dashboard spec §3): one system across every
 * screen. Every state pairs a shape with a text label; color never carries
 * meaning alone. Normal is grey — color is reserved for abnormal states.
 *
 * Deterministic-criticality mapping used until the probabilistic risk
 * module is enabled: risk high → Elevated, elevated → Watch, low → Normal.
 */

import type { RiskLevel } from './types'
import { useLang, type MessageKey } from './i18n'

export type StatusState = 'elevated' | 'watch' | 'normal' | 'abstained'

const STATE_SHAPES: Record<StatusState, string> = {
  elevated: '▲',
  watch: '◆',
  normal: '●',
  abstained: '■',
}

const STATE_LABEL_KEYS: Record<StatusState, MessageKey> = {
  elevated: 'status.elevated',
  watch: 'status.watch',
  normal: 'status.normal',
  abstained: 'status.abstained',
}

export function StatusBadge({
  state,
  shapeOnly = false,
}: {
  state: StatusState
  shapeOnly?: boolean
}) {
  const { t } = useLang()
  return (
    <span className={`status-badge status-${state}`}>
      <span className="status-shape" aria-hidden="true">
        {STATE_SHAPES[state]}
      </span>
      {!shapeOnly && t(STATE_LABEL_KEYS[state])}
    </span>
  )
}

/** Deterministic assessment → spec status state. */
export function statusFromRisk(riskLevel: RiskLevel): StatusState {
  if (riskLevel === 'high') return 'elevated'
  if (riskLevel === 'elevated') return 'watch'
  return 'normal'
}
