/**
 * Step 3 — assessment report: run the scanner against the pinned version,
 * then read back the stored report. Every finding renders its evidence
 * citations; data gaps render as gaps, never as bare scores.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, getAssessment, listAssessments, runAssessment } from '../api'
import type {
  AssessmentReport,
  AssessmentSummary,
  EvidenceCitation,
  Finding,
  RiskForecast,
  ServiceAssessment,
  ThermalExposure,
} from '../types'
import { StatusBadge, statusFromRisk } from '../status'
import { ErrorNote } from './ErrorNote'

interface Props {
  facilityId: string
  onBack: () => void
}

const FINDING_LABELS: Record<Finding['kind'], string> = {
  single_point_of_failure: 'Single point of failure',
  missing_redundancy: 'Missing redundancy',
  unserved_service: 'Unserved service',
  life_safety_isolation: 'Life-safety isolation',
  thermal_buffer_short: 'Thermal buffer < response time',
}

function CitationList({ citations }: { citations: EvidenceCitation[] }) {
  if (citations.length === 0) {
    return <span className="empty">no citations</span>
  }
  return (
    <ul className="citations">
      {citations.map((citation) => (
        <li key={citation.record_id}>
          <code>{citation.kind}</code> — {citation.claim} (provenance #{citation.record_id})
        </li>
      ))}
    </ul>
  )
}

function riskClass(riskLevel: string): string {
  return `risk-${riskLevel}`
}

/** Life-safety marker: a hospital service whose supply must stay isolated. */
function ServiceName({ service }: { service: ServiceAssessment }) {
  return (
    <>
      <code>{service.service_id}</code>{' '}
      {service.life_safety && <span className="badge life_safety">life safety</span>}
    </>
  )
}

/** Thermal buffer cell (RDS M3-C): post-fault buffer vs response time.
 *  `no deficit` = supply covers demand after the worst fault; `—` = no
 *  thermal attributes on the service. Abstains when response time unknown. */
function ThermalCell({ thermal }: { thermal?: ThermalExposure | null }) {
  if (!thermal) {
    return <span className="muted">—</span>
  }
  const buffer = thermal.buffer_hours_after_worst_fault
  const response = thermal.response_hours
  if (buffer === null) {
    return <span className="thermal-ok">no deficit</span>
  }
  if (response === null) {
    return <span className="muted">buffer {buffer.toFixed(1)} h (response unscored)</span>
  }
  const tight = buffer < response
  return (
    <span className={tight ? 'thermal-tight' : 'thermal-ok'}>
      {buffer.toFixed(1)} h vs {response} h response
    </span>
  )
}

/** Forecasts are informational estimates with uncertainty bounds — the flag
 *  exists so the module can be evaluated; nothing executes on these values. */
function Forecasts({ forecasts }: { forecasts: RiskForecast[] }) {
  if (forecasts.length === 0) {
    return null
  }
  return (
    <>
      <h3>Risk forecasts (WP2, feature-flagged)</h3>
      <p className="note">
        Informational estimates with uncertainty bounds — reported, not gated, and
        nothing in the system acts on them. No equipment control exists in this product.
      </p>
      <table>
        <thead>
          <tr>
            <th>Asset</th>
            <th>p(fault, {forecasts[0].horizon_days}d)</th>
            <th>95% band</th>
            <th>Redundancy</th>
            <th>Basis</th>
          </tr>
        </thead>
        <tbody>
          {forecasts.map((forecast) => (
            <tr key={forecast.asset_key}>
              <td>
                <code>{forecast.asset_key}</code>
              </td>
              {forecast.status === 'abstained' ? (
                <td colSpan={2} className="note">
                  abstained — {forecast.abstention_reason}
                </td>
              ) : (
                <>
                  <td>{forecast.p_fault.toFixed(3)}</td>
                  <td>
                    [{forecast.lower.toFixed(3)}, {forecast.upper.toFixed(3)}]
                  </td>
                </>
              )}
              <td>{forecast.redundancy_class ?? '—'}</td>
              <td>{forecast.basis}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function ReportView({ report }: { report: AssessmentReport }) {
  // Spec §4.1: the headline ranks Tier C services. Pre-v1.2 reports carry no
  // tier — fall back to all assessed services, labeled honestly.
  const tiered = report.services.every((service) => service.tier)
  const tierC = tiered
    ? report.services.filter((service) => service.tier?.tier === 'C')
    : report.services
  const attention = tierC.filter(
    (service) => service.criticality.risk_level !== 'low',
  )
  const gapServices = report.services.filter(
    (service) => service.data_gaps.length > 0,
  )

  // Tile 2 — lowest redundancy: a first fault that interrupts a service with
  // designed redundancy is the erosion the spec cares about.
  const interrupted = tierC.filter(
    (service) => !service.exposure.first_fault_tolerated,
  )
  const lowest =
    interrupted.length > 0
      ? interrupted.reduce((a, b) =>
          a.single_points_of_failure.length >= b.single_points_of_failure.length
            ? a
            : b,
        )
      : null

  // Tile 3 — shortest time to loss: deterministic thermal buffer after the
  // worst fault. The p10 forecast needs the (default-off) forecasting module.
  const thermals = tierC.filter(
    (service) =>
      service.thermal !== null &&
      service.thermal !== undefined &&
      service.thermal.buffer_hours_after_worst_fault !== null,
  )
  const tightest = thermals.reduce<(typeof tierC)[number] | null>(
    (best, service) => {
      const buffer = service.thermal?.buffer_hours_after_worst_fault ?? null
      const bestBuffer = best?.thermal?.buffer_hours_after_worst_fault ?? null
      if (buffer === null) return best
      if (bestBuffer === null || buffer < bestBuffer) return service
      return best
    },
    null,
  )

  // Tile 4 — evidence coverage: share of Tier C services with at least one
  // evidence citation (proxy; the RDS S-2.3 gate rate is not computed here).
  const withEvidence = tierC.filter((service) => service.evidence.length > 0)

  const defaultSelection = attention[0] ?? tierC[0] ?? report.services[0] ?? null
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected =
    report.services.find((service) => service.service_id === selectedId) ??
    defaultSelection

  const topFinding = report.findings[0] ?? null

  return (
    <div>
      <div className="report-hero">
        <h2>
          {attention.length === 0
            ? tiered
              ? 'All Tier C services within tolerance'
              : 'All services within tolerance'
            : `${attention.length} ${tiered ? 'Tier C ' : ''}services need attention`}
        </h2>
        <p className="lede">
          {topFinding !== null
            ? `Top issue: ${topFinding.title}.`
            : 'No findings — every service tolerates a first fault.'}{' '}
          Pinned to graph version <strong>v{report.graph_version}</strong> —
          this report is stored and reproducible byte-for-byte. States come from
          the deterministic assessment; 72 h probabilistic risk (90% intervals)
          needs the forecasting module, which is off by default.
        </p>
        <p className="freshness">
          Recomputed {report.evidence_window?.to ?? '—'} · model RDS v1.2
        </p>
      </div>

      <div className="stat-cards">
        <div className="stat-card">
          <p className="stat-label">Critical services elevated</p>
          <div className="stat-value">
            {attention.length}
            <small> / {tierC.length}</small>
          </div>
          <p className="stat-note">
            {tiered ? 'Tier C services, deterministic state' : 'assessed services'}
            {gapServices.length > 0
              ? ` · ${gapServices.length} with data gaps`
              : ' · no data gaps'}
          </p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Lowest redundancy now</p>
          <div className="stat-value">
            {lowest === null ? (
              'design'
            ) : (
              <>
                {lowest.redundancy}
                <small> → first fault interrupts</small>
              </>
            )}
          </div>
          <p className="stat-note">
            {lowest === null
              ? 'all first faults tolerated'
              : `${lowest.service_id} — ${lowest.single_points_of_failure.length} SPOF(s)`}
          </p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Shortest time to loss</p>
          <div className="stat-value">
            {tightest === null
              ? '—'
              : `${(tightest.thermal?.buffer_hours_after_worst_fault ?? 0).toFixed(1)} h`}
          </div>
          <p className="stat-note">
            {tightest === null
              ? 'no thermal buffers on this site'
              : `${tightest.service_id} · thermal buffer vs ${
                  tightest.thermal?.response_hours ?? '?'
                } h response · p10 forecasting off`}
          </p>
        </div>
        <div className="stat-card">
          <p className="stat-label">Evidence coverage</p>
          <div className="stat-value">
            {tierC.length === 0
              ? '—'
              : `${Math.round((withEvidence.length / tierC.length) * 100)}%`}
          </div>
          <p className="stat-note">
            Tier C services with ≥ 1 evidence citation ({withEvidence.length}/
            {tierC.length}) · RDS S-2.3 gate rate not yet computed
          </p>
        </div>
      </div>

      <h3>Findings (ranked)</h3>
      {report.findings.length === 0 ? (
        <p className="empty">No findings — every service tolerates a first fault.</p>
      ) : (
        <ol className="findings">
          {report.findings.map((finding) => (
            <li key={`${finding.kind}-${finding.subject}`}>
              <span className={`badge ${finding.kind}`}>
                {FINDING_LABELS[finding.kind]}
              </span>{' '}
              <strong>{finding.title}</strong>
              <p>{finding.detail}</p>
              <CitationList citations={finding.evidence} />
            </li>
          ))}
        </ol>
      )}

      <h3>Service risk table</h3>
      <table>
        <thead>
          <tr>
            <th>Service</th>
            <th>Tier</th>
            <th>Redundancy</th>
            <th>State</th>
            <th>Criticality</th>
            <th>Thermal buffer</th>
            <th>First fault</th>
            <th>SPOFs</th>
          </tr>
        </thead>
        <tbody>
          {report.services.map((service) => (
            <tr
              key={service.service_id}
              onClick={() => setSelectedId(service.service_id)}
              style={{ cursor: 'pointer' }}
            >
              <td>
                <ServiceName service={service} />
              </td>
              <td>
                {service.tier ? (
                  <span className={`badge tier tier-${service.tier.tier}`}>
                    {service.tier.tier} · CI {service.tier.ci}
                  </span>
                ) : (
                  '—'
                )}
              </td>
              <td>{service.redundancy}</td>
              <td>
                <StatusBadge state={statusFromRisk(service.criticality.risk_level)} />
              </td>
              <td>
                <span className={riskClass(service.criticality.risk_level)}>
                  {service.criticality.score}
                </span>{' '}
                {service.criticality.drivers.join('; ')}
              </td>
              <td>
                <ThermalCell thermal={service.thermal} />
              </td>
              <td>{service.exposure.first_fault_tolerated ? 'tolerated' : 'interrupts'}</td>
              <td>
                {service.single_points_of_failure.length === 0
                  ? '—'
                  : service.single_points_of_failure.map((spof) => spof.asset_id).join(', ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {selected !== null && (
        <div className="why-rank">
          <h3>Why this rank — {selected.name}</h3>
          <p>
            Criticality {selected.criticality.score} ({selected.criticality.risk_level}){' '}
            from: {selected.criticality.drivers.join('; ')}.{' '}
            {selected.exposure.first_fault_tolerated
              ? 'A first fault is tolerated'
              : 'A first fault interrupts this service'}
            {selected.exposure.concurrent_faults_tolerated > 0
              ? `, and ${selected.exposure.concurrent_faults_tolerated} further concurrent fault(s) beyond the first remain tolerated.`
              : ' with no tolerance beyond the first fault.'}
          </p>
          {selected.single_points_of_failure.length > 0 && (
            <p>
              Single points of failure:{' '}
              {selected.single_points_of_failure
                .map((spof) => `${spof.asset_id} (${spof.reason})`)
                .join(', ')}
              .
            </p>
          )}
          {selected.thermal && (
            <p>
              Thermal buffer after worst fault:{' '}
              {selected.thermal.buffer_hours_after_worst_fault === null
                ? 'no deficit'
                : `${selected.thermal.buffer_hours_after_worst_fault.toFixed(1)} h${
                    selected.thermal.response_hours !== null
                      ? ` vs ${selected.thermal.response_hours} h response`
                      : ' (response unscored)'
                  }`}
              .
            </p>
          )}
          {selected.data_gaps.length > 0 && (
            <p>
              Data gaps (shown as gaps, never guessed): {selected.data_gaps.join('; ')}.
            </p>
          )}
          <p className="note">
            Model status: deterministic RDS v1.2 assessment · probabilistic 72 h
            risk abstains (forecasting module off).
          </p>
          <CitationList citations={selected.evidence} />
        </div>
      )}

      <h3>Assets</h3>
      <table>
        <thead>
          <tr>
            <th>Asset</th>
            <th>Score</th>
            <th>Exposes</th>
            <th>Absorbed</th>
          </tr>
        </thead>
        <tbody>
          {report.assets.map((asset) => (
            <tr key={asset.node_key}>
              <td>
                <code>{asset.node_key}</code>
              </td>
              <td>
                <span className={riskClass(asset.criticality.risk_level)}>
                  {asset.criticality.score}
                </span>{' '}
                {asset.criticality.drivers.join('; ')}
              </td>
              <td>{asset.exposed_services.join(', ') || '—'}</td>
              <td>{asset.tolerated_services.join(', ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Data gaps</h3>
      {report.data_gaps.length === 0 ? (
        <p className="empty">None.</p>
      ) : (
        <ul>
          {report.data_gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      )}
      {report.open_questions.length > 0 && (
        <>
          <h3>Open questions</h3>
          <ul>
            {report.open_questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </>
      )}

      <Forecasts forecasts={report.forecasts} />

      <p className="note mode-notice">
        Shadow mode: outputs are logged and timestamped for validation before
        events. No notifications go to operations and no confirm actions are
        available — this product has zero control authority over equipment.
      </p>
    </div>
  )
}

export function ReportStep({ facilityId, onBack }: Props) {
  const [report, setReport] = useState<AssessmentReport | null>(null)
  const [history, setHistory] = useState<AssessmentSummary[]>([])
  const [running, setRunning] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadHistory = useCallback(async () => {
    setError(null)
    try {
      setHistory(await listAssessments(facilityId))
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : String(cause))
    }
  }, [facilityId])

  useEffect(() => {
    void loadHistory().finally(() => setLoading(false))
  }, [loadHistory])

  async function run() {
    setRunning(true)
    setError(null)
    try {
      setReport(await runAssessment(facilityId, 'scanner_ui'))
      await loadHistory()
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : String(cause))
    } finally {
      setRunning(false)
    }
  }

  async function loadStored(assessmentId: number) {
    setError(null)
    try {
      setReport(await getAssessment(facilityId, assessmentId))
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : String(cause))
    }
  }

  return (
    <section>
      <h2>Assessment report</h2>
      <div className="actions">
        <button type="button" onClick={onBack}>
          Back to topology
        </button>
        <button
          type="button"
          className="primary"
          disabled={running}
          onClick={() => void run()}
        >
          {running ? 'Assessing…' : 'Run new assessment'}
        </button>
      </div>
      <ErrorNote message={error} />

      {loading && <p className="loading">Loading assessment history…</p>}
      {!loading && history.length === 0 && report === null && (
        <p className="empty">
          No assessments yet. Commit a topology version, then run the first assessment.
        </p>
      )}
      {!loading && history.length > 0 && (
        <div className="history">
          <h3>Stored assessments</h3>
          <ul>
            {history.map((summary) => (
              <li key={summary.id}>
                <button
                  type="button"
                  className="link"
                  onClick={() => void loadStored(summary.id)}
                >
                  #{summary.id}
                </button>{' '}
                — graph v{summary.graph_version_no} ({new Date(summary.created_at).toISOString()})
              </li>
            ))}
          </ul>
        </div>
      )}
      {report !== null && <ReportView report={report} />}
    </section>
  )
}
