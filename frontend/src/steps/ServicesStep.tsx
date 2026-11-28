/**
 * Services screen (Operator Dashboard spec §4.3): every assessed service with
 * its RDS S-1 tier and C/K/T breakdown, redundancy design and current
 * margin, thermal service variable, and evidence. Risk history over 30 days
 * and tier-override history are not in this backend yet and are labeled as
 * unavailable — never simulated.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, getAssessment, listAssessments } from '../api'
import type { AssessmentReport, ServiceAssessment, ThermalExposure } from '../types'
import { StatusBadge, statusFromRisk } from '../status'
import { CitationList } from './citations'
import { ErrorNote } from './ErrorNote'

function ServiceVariable({ thermal }: { thermal: ThermalExposure | null | undefined }) {
  if (!thermal || (thermal.temp_limit_c === null && thermal.temp_now_c === null)) {
    return (
      <>
        — <span className="muted">(service variable not recorded)</span>
      </>
    )
  }
  return (
    <>
      {thermal.temp_now_c === null ? 'unknown now' : `${thermal.temp_now_c} °C now`}
      {thermal.temp_limit_c !== null && <> · limit ≤ {thermal.temp_limit_c} °C</>}
    </>
  )
}

function ServiceDetail({ service }: { service: ServiceAssessment }) {
  const tier = service.tier
  return (
    <section className="service-detail">
      <h4>
        <code>{service.service_id}</code> {service.name}
        {service.life_safety && <span className="badge life_safety">life safety</span>}
      </h4>
      <table>
        <tbody>
          <tr>
            <th>State</th>
            <td>
              <StatusBadge state={statusFromRisk(service.criticality.risk_level)} />{' '}
              criticality {service.criticality.score} — {service.criticality.drivers.join('; ')}
            </td>
          </tr>
          <tr>
            <th>Tier (RDS S-1)</th>
            <td>
              {tier ? (
                <>
                  <span className={`badge tier tier-${tier.tier}`}>{tier.tier}</span> CI {tier.ci} =
                  C {tier.consequence} × K {tier.coupling} × T {tier.time_dim}
                  {tier.life_safety && <> · life-safety attribute</>}
                  {tier.sla && <> · SLA</>}
                  <span className="muted"> — {tier.drivers.join('; ')}</span>
                </>
              ) : (
                <>
                  — <span className="muted">(pre-v1.2 report: no tier stored)</span>
                </>
              )}
            </td>
          </tr>
          <tr>
            <th>Redundancy</th>
            <td>
              design {service.redundancy}; a first fault is{' '}
              {service.exposure.first_fault_tolerated ? 'tolerated' : 'NOT tolerated — interrupts the service'}
              {service.exposure.concurrent_faults_tolerated > 0 && (
                <> · {service.exposure.concurrent_faults_tolerated} further concurrent fault(s) tolerated</>
              )}
              {service.single_points_of_failure.length > 0 && (
                <>
                  {' '}· SPOF{service.single_points_of_failure.length > 1 ? 's' : ''}:{' '}
                  {service.single_points_of_failure
                    .map((spof) => `${spof.asset_id} (${spof.reason})`)
                    .join(', ')}
                </>
              )}
            </td>
          </tr>
          <tr>
            <th>Thermal buffer (M3-C)</th>
            <td>
              {service.thermal ? (
                <>
                  {service.thermal.buffer_hours_after_worst_fault === null
                    ? 'no post-fault deficit'
                    : `${service.thermal.buffer_hours_after_worst_fault.toFixed(2)} h after the worst fault${
                        service.thermal.response_hours !== null
                          ? ` vs ${service.thermal.response_hours} h response`
                          : ' (response time unknown — scored without response comparison)'
                      }`}
                  {service.thermal.ride_through_min !== null && (
                    <> · ride-through {service.thermal.ride_through_min} min</>
                  )}
                </>
              ) : (
                <>— <span className="muted">(no thermal attributes)</span></>
              )}
            </td>
          </tr>
          <tr>
            <th>Service variable</th>
            <td>
              <ServiceVariable thermal={service.thermal} />
            </td>
          </tr>
          <tr>
            <th>Evidence</th>
            <td>
              <CitationList citations={service.evidence} />
            </td>
          </tr>
          <tr>
            <th>Data gaps</th>
            <td>
              {service.data_gaps.length === 0 ? (
                <span className="empty">none</span>
              ) : (
                service.data_gaps.join('; ')
              )}
            </td>
          </tr>
          <tr>
            <th>Risk history (30 d)</th>
            <td>
              — <span className="muted">(not computed yet: needs time-stamped assessment history; only deterministic snapshots are stored today)</span>
            </td>
          </tr>
          <tr>
            <th>Tier override history</th>
            <td>
              — <span className="muted">(not supported yet: overrides require the approver workflow (RDS S-1.2 rule 4), which is not built)</span>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  )
}

export function ServicesStep({ facilityId }: { facilityId: string }) {
  const [report, setReport] = useState<AssessmentReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadLatest = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const history = await listAssessments(facilityId)
      if (history.length === 0) {
        setReport(null)
      } else {
        const newest = history.reduce((a, b) => (a.id >= b.id ? a : b))
        setReport(await getAssessment(facilityId, newest.id))
      }
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }, [facilityId])

  useEffect(() => {
    void loadLatest()
  }, [loadLatest])

  return (
    <section>
      <h2>Services</h2>
      <p className="note">
        Every assessed service with its tier, redundancy margin, thermal buffer
        and evidence. Risk history over 30 days and tier-override history are
        not computed by this backend yet — they are marked unavailable below,
        not simulated.
      </p>
      <div className="actions">
        <button type="button" onClick={() => void loadLatest()}>
          Reload
        </button>
      </div>
      <ErrorNote message={error} onRetry={loadLatest} />
      {loading && <p className="loading">Loading latest assessment…</p>}
      {!loading && report === null && (
        <p className="empty">
          No assessments yet — run one from Overview, or start from Data
          quality and the dependency graph.
        </p>
      )}
      {report !== null && (
        <>
          <p className="note">
            From assessment of graph version <strong>v{report.graph_version}</strong> —{' '}
            {report.services.length} service(s). Select a service on Overview to
            see its ranking rationale; full detail per service is below.
          </p>
          {report.services.map((service) => (
            <ServiceDetail key={service.service_id} service={service} />
          ))}
        </>
      )}
    </section>
  )
}
