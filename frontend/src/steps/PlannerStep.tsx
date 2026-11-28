/**
 * Maintenance planner screen (Operator Dashboard spec §4.5). The planner
 * backend (plan cards, do(a) intervention simulation, feasibility checks,
 * work-order creation) is not built yet — this screen never fabricates plan
 * comparisons. What it does show is the real readiness data the planner will
 * consume: per-service time-to-loss inputs (thermal buffer vs response) and
 * the redundancy constraints any plan must respect.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, getAssessment, listAssessments } from '../api'
import type { AssessmentReport } from '../types'
import { StatusBadge, statusFromRisk } from '../status'
import { ErrorNote } from './ErrorNote'

function BufferCell({
  bufferHours,
  responseHours,
}: {
  bufferHours: number | null
  responseHours: number | null
}) {
  if (bufferHours === null) return <span className="thermal-ok">no deficit</span>
  if (responseHours === null) {
    return (
      <span title="response time unknown — margin cannot be scored">
        ■ abstained
      </span>
    )
  }
  return bufferHours < responseHours ? (
    <span className="thermal-tight">{bufferHours.toFixed(2)} h &lt; {responseHours} h response</span>
  ) : (
    <span className="thermal-ok">{bufferHours.toFixed(2)} h ≥ {responseHours} h response</span>
  )
}

export function PlannerStep({ facilityId }: { facilityId: string }) {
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

  const tight = report?.services.filter(
    (service) =>
      service.thermal?.buffer_hours_after_worst_fault !== null &&
      service.thermal?.buffer_hours_after_worst_fault !== undefined,
  )
  const constrained = report?.services.filter(
    (service) =>
      !service.exposure.first_fault_tolerated ||
      service.single_points_of_failure.length > 0,
  )

  return (
    <section>
      <h2>Maintenance planner</h2>
      <p className="note">
        The planner itself — plan cards, do(a) intervention simulation,
        expected-loss comparison, parts and technician feasibility, work-order
        creation — requires the M3-C planner module, which is not wired to this
        backend yet. Plans are never issued automatically; nothing here runs
        equipment (shadow mode, zero control authority). Below is the real
        planning-readiness data the planner will consume when it lands.
      </p>
      <ErrorNote message={error} onRetry={loadLatest} />
      {loading && <p className="loading">Loading latest assessment…</p>}
      {!loading && report === null && (
        <p className="empty">No assessments yet — run one from Overview first.</p>
      )}
      {report !== null && (
        <>
          <h3>Time-to-loss inputs (deterministic)</h3>
          <p className="note">
            Thermal buffer after the worst fault against the response target.
            Where buffer &lt; response, any maintenance window touching the
            serving chain eats an already-negative margin — the constraint the
            future planner will flag first. Probabilistic risk curves over the
            horizon (the spec’s 90% bands) need the default-off forecasting
            module.
          </p>
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th>State</th>
                <th>Buffer vs response</th>
                <th>Ride-through</th>
              </tr>
            </thead>
            <tbody>
              {(tight ?? []).map((service) => (
                <tr key={service.service_id}>
                  <td>
                    <code>{service.service_id}</code> {service.name}
                  </td>
                  <td>
                    <StatusBadge state={statusFromRisk(service.criticality.risk_level)} />
                  </td>
                  <td>
                    <BufferCell
                      bufferHours={
                        service.thermal?.buffer_hours_after_worst_fault ?? null
                      }
                      responseHours={service.thermal?.response_hours ?? null}
                    />
                  </td>
                  <td>
                    {service.thermal?.ride_through_min === null ||
                    service.thermal?.ride_through_min === undefined
                      ? '—'
                      : `${service.thermal.ride_through_min} min`}
                  </td>
                </tr>
              ))}
              {(tight ?? []).length === 0 && (
                <tr>
                  <td colSpan={4}>
                    <span className="empty">No thermal buffers recorded on this site.</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <h3>Redundancy constraints a plan must respect</h3>
          <p className="note">
            Services that already lose their first fault, or that hang on a
            single point of failure. Work orders in the future planner will
            carry these as start conditions (e.g. “start only if the CDU group
            has ≥ 5 available”).
          </p>
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th>First fault</th>
                <th>Concurrent margin</th>
                <th>SPOFs</th>
              </tr>
            </thead>
            <tbody>
              {(constrained ?? []).map((service) => (
                <tr key={service.service_id}>
                  <td>
                    <code>{service.service_id}</code> {service.name}
                  </td>
                  <td>
                    {service.exposure.first_fault_tolerated ? 'tolerated' : 'interrupts'}
                  </td>
                  <td>
                    {service.exposure.concurrent_faults_tolerated > 0
                      ? `${service.exposure.concurrent_faults_tolerated} fault(s) beyond the first`
                      : 'none beyond the first'}
                  </td>
                  <td>
                    {service.single_points_of_failure.length === 0
                      ? '—'
                      : service.single_points_of_failure
                          .map((spof) => spof.asset_id)
                          .join(', ')}
                  </td>
                </tr>
              ))}
              {(constrained ?? []).length === 0 && (
                <tr>
                  <td colSpan={4}>
                    <span className="empty">No redundancy-constrained services.</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <p className="note">
            Not available yet (never simulated): plan cards with peak risk and
            expected 7-day loss, per-plan risk curves, parts/technician
            feasibility via InsmartFix <code>/resources</code>, tenant-calendar
            conflict checks, work-order preview, and the confirm-and-create
            action. The planner lands with the M3-C release; portfolio-level
            planning follows in R3.
          </p>
        </>
      )}
    </section>
  )
}
