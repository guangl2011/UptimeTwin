/**
 * Step 3 — assessment report: run the scanner against the pinned version,
 * then read back the stored report. Every finding renders its evidence
 * citations; data gaps render as gaps, never as bare scores. Fully
 * translated (EN/CN) via the shared i18n catalog.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, getAssessment, listAssessments, runAssessment } from '../api'
import type {
  AssessmentReport,
  AssessmentSummary,
  Finding,
  RiskForecast,
  ServiceAssessment,
  ThermalExposure,
} from '../types'
import { StatusBadge, statusFromRisk } from '../status'
import { useLang, type MessageKey } from '../i18n'
import { CitationList } from './citations'
import { ErrorNote } from './ErrorNote'

interface Props {
  facilityId: string
  onBack: () => void
}

const FINDING_LABEL_KEYS: Record<Finding['kind'], MessageKey> = {
  single_point_of_failure: 'finding.single_point_of_failure',
  missing_redundancy: 'finding.missing_redundancy',
  unserved_service: 'finding.unserved_service',
  life_safety_isolation: 'finding.life_safety_isolation',
  thermal_buffer_short: 'finding.thermal_buffer_short',
}

function riskClass(riskLevel: string): string {
  return `risk-${riskLevel}`
}

/** Life-safety marker: a hospital service whose supply must stay isolated. */
function ServiceName({ service }: { service: ServiceAssessment }) {
  const { t } = useLang()
  return (
    <>
      <code>{service.service_id}</code>{' '}
      {service.life_safety && (
        <span className="badge life_safety">{t('badge.lifeSafety')}</span>
      )}
    </>
  )
}

/** Thermal buffer cell (RDS M3-C): post-fault buffer vs response time.
 *  `no deficit` = supply covers demand after the worst fault; `—` = no
 *  thermal attributes on the service. Abstains when response time unknown. */
function ThermalCell({ thermal }: { thermal?: ThermalExposure | null }) {
  const { t } = useLang()
  if (!thermal) {
    return <span className="muted">—</span>
  }
  const buffer = thermal.buffer_hours_after_worst_fault
  const response = thermal.response_hours
  if (buffer === null) {
    return <span className="thermal-ok">{t('thermal.noDeficit')}</span>
  }
  if (response === null) {
    return (
      <span className="muted">{t('thermal.bufferUnscored', { h: buffer.toFixed(1) })}</span>
    )
  }
  const tight = buffer < response
  return (
    <span className={tight ? 'thermal-tight' : 'thermal-ok'}>
      {t('thermal.vsResponse', { b: buffer.toFixed(1), r: response })}
    </span>
  )
}

/** Forecasts are informational estimates with uncertainty bounds — the flag
 *  exists so the module can be evaluated; nothing executes on these values. */
function Forecasts({ forecasts }: { forecasts: RiskForecast[] }) {
  const { t } = useLang()
  if (forecasts.length === 0) {
    return null
  }
  return (
    <>
      <h3>{t('forecasts.title')}</h3>
      <p className="note">{t('forecasts.note')}</p>
      <table>
        <thead>
          <tr>
            <th>{t('th.asset')}</th>
            <th>{t('forecasts.pFault', { d: forecasts[0].horizon_days })}</th>
            <th>{t('forecasts.band')}</th>
            <th>{t('th.redundancy')}</th>
            <th>{t('th.basis')}</th>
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
                  {t('forecasts.abstained', { reason: forecast.abstention_reason ?? '—' })}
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
  const { t } = useLang()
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
              ? t('report.heroAllTierC')
              : t('report.heroAll')
            : tiered
              ? t('report.heroAttentionTier', { n: attention.length })
              : t('report.heroAttentionPlain', { n: attention.length })}
        </h2>
        <p className="lede">
          {topFinding !== null
            ? t('report.topIssue', { title: topFinding.title })
            : t('report.noFindings')}{' '}
          {t('report.pinned', { n: report.graph_version })}
        </p>
        <p className="freshness">
          {t('report.recomputed', {
            ts: report.evidence_window?.to ?? '—',
          })}
        </p>
      </div>

      <div className="stat-cards">
        <div className="stat-card">
          <p className="stat-label">{t('report.statElevated')}</p>
          <div className="stat-value">
            {attention.length}
            <small> / {tierC.length}</small>
          </div>
          <p className="stat-note">
            {tiered ? t('report.statTierCNote') : t('report.statAssessedNote')}
            {gapServices.length > 0
              ? ` · ${t('report.withGaps', { n: gapServices.length })}`
              : ` · ${t('report.noGaps')}`}
          </p>
        </div>
        <div className="stat-card">
          <p className="stat-label">{t('report.statLowest')}</p>
          <div className="stat-value">
            {lowest === null ? (
              t('report.statDesign')
            ) : (
              <>
                {lowest.redundancy}
                <small> {t('report.statInterrupts')}</small>
              </>
            )}
          </div>
          <p className="stat-note">
            {lowest === null
              ? t('report.allTolerated')
              : t('report.spofNote', {
                  id: lowest.service_id,
                  n: lowest.single_points_of_failure.length,
                })}
          </p>
        </div>
        <div className="stat-card">
          <p className="stat-label">{t('report.statTimeToLoss')}</p>
          <div className="stat-value">
            {tightest === null
              ? '—'
              : `${(tightest.thermal?.buffer_hours_after_worst_fault ?? 0).toFixed(1)} h`}
          </div>
          <p className="stat-note">
            {tightest === null
              ? t('report.noThermal')
              : t('report.thermalNote', {
                  id: tightest.service_id,
                  r: tightest.thermal?.response_hours ?? '?',
                })}
          </p>
        </div>
        <div className="stat-card">
          <p className="stat-label">{t('report.statEvidence')}</p>
          <div className="stat-value">
            {tierC.length === 0
              ? '—'
              : `${Math.round((withEvidence.length / tierC.length) * 100)}%`}
          </div>
          <p className="stat-note">
            {t('report.evidenceNote', {
              a: withEvidence.length,
              b: tierC.length,
            })}
          </p>
        </div>
      </div>

      <h3>{t('report.findingsTitle')}</h3>
      {report.findings.length === 0 ? (
        <p className="empty">{t('report.noFindings')}</p>
      ) : (
        <ol className="findings">
          {report.findings.map((finding) => (
            <li key={`${finding.kind}-${finding.subject}`}>
              <span className={`badge ${finding.kind}`}>
                {t(FINDING_LABEL_KEYS[finding.kind])}
              </span>{' '}
              <strong>{finding.title}</strong>
              <p>{finding.detail}</p>
              <CitationList citations={finding.evidence} />
            </li>
          ))}
        </ol>
      )}

      <h3>{t('report.tableTitle')}</h3>
      <table>
        <thead>
          <tr>
            <th>{t('th.service')}</th>
            <th>{t('th.tier')}</th>
            <th>{t('th.redundancy')}</th>
            <th>{t('th.state')}</th>
            <th>{t('th.criticality')}</th>
            <th>{t('th.thermalBuffer')}</th>
            <th>{t('th.firstFault')}</th>
            <th>{t('th.spofs')}</th>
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
              <td>
                {service.exposure.first_fault_tolerated
                  ? t('services.tolerated')
                  : t('workorders.interrupts')}
              </td>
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
          <h3>{t('report.whyTitle', { name: selected.name })}</h3>
          <p>
            {t('report.whyCriticality', {
              score: selected.criticality.score,
              level: selected.criticality.risk_level,
              drivers: selected.criticality.drivers.join('; '),
              tolerance: selected.exposure.first_fault_tolerated
                ? t('report.tolerated')
                : t('report.interrupts'),
            })}
            {selected.exposure.concurrent_faults_tolerated > 0
              ? t('report.concurrentTail', {
                  n: selected.exposure.concurrent_faults_tolerated,
                })
              : t('report.noConcurrentTail')}
          </p>
          {selected.single_points_of_failure.length > 0 && (
            <p>
              {t('report.whySpofs', {
                list: selected.single_points_of_failure
                  .map((spof) => `${spof.asset_id} (${spof.reason})`)
                  .join(', '),
              })}
            </p>
          )}
          {selected.thermal && (
            <p>
              {t('report.whyThermal', {
                value:
                  selected.thermal.buffer_hours_after_worst_fault === null
                    ? t('thermal.noDeficit')
                    : `${selected.thermal.buffer_hours_after_worst_fault.toFixed(1)} h${
                        selected.thermal.response_hours !== null
                          ? ` ${t('services.vsResponse', { r: selected.thermal.response_hours })}`
                          : ` ${t('services.responseUnknown')}`
                      }`,
              })}
            </p>
          )}
          {selected.data_gaps.length > 0 && (
            <p>{t('report.whyGaps', { gaps: selected.data_gaps.join('; ') })}</p>
          )}
          <p className="note">{t('report.modelStatus')}</p>
          <CitationList citations={selected.evidence} />
        </div>
      )}

      <h3>{t('report.assetsTitle')}</h3>
      <table>
        <thead>
          <tr>
            <th>{t('th.asset')}</th>
            <th>{t('th.score')}</th>
            <th>{t('th.exposes')}</th>
            <th>{t('th.absorbed')}</th>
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

      <h3>{t('report.gapsTitle')}</h3>
      {report.data_gaps.length === 0 ? (
        <p className="empty">{t('report.gapsNone')}</p>
      ) : (
        <ul>
          {report.data_gaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      )}
      {report.open_questions.length > 0 && (
        <>
          <h3>{t('report.questionsTitle')}</h3>
          <ul>
            {report.open_questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </>
      )}

      <Forecasts forecasts={report.forecasts} />

      <p className="note mode-notice">{t('report.shadowNotice')}</p>
    </div>
  )
}

export function ReportStep({ facilityId, onBack }: Props) {
  const { t } = useLang()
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
      <h2>{t('report.title')}</h2>
      <div className="actions">
        <button type="button" onClick={onBack}>
          {t('report.back')}
        </button>
        <button
          type="button"
          className="primary"
          disabled={running}
          onClick={() => void run()}
        >
          {running ? t('action.assessing') : t('action.run')}
        </button>
      </div>
      <ErrorNote message={error} />

      {loading && <p className="loading">{t('report.loadingHistory')}</p>}
      {!loading && history.length === 0 && report === null && (
        <p className="empty">{t('report.noneYet')}</p>
      )}
      {!loading && history.length > 0 && (
        <div className="history">
          <h3>{t('report.stored')}</h3>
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
