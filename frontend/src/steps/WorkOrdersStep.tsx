/**
 * Work orders · InsmartFix screen (Operator Dashboard spec §4.8). The
 * work-order pipeline (drafts, confirmations, InsmartFix status sync,
 * structured close-out) is not built yet — this backend has no work-order
 * store and the product runs in shadow mode with zero control authority, so
 * this screen shows no orders. It does show the real redundancy constraints
 * that future work orders will carry as start conditions.
 */

import { useCallback, useEffect, useState } from 'react'
import { ApiError, getAssessment, listAssessments } from '../api'
import type { AssessmentReport } from '../types'
import { ErrorNote } from './ErrorNote'

export function WorkOrdersStep({ facilityId }: { facilityId: string }) {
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

  const spofRows =
    report?.services.flatMap((service) =>
      service.single_points_of_failure.map((spof) => ({
        asset: spof.asset_id,
        reason: spof.reason,
        service: service.service_id,
      })),
    ) ?? []

  return (
    <section>
      <h2>Work orders · InsmartFix</h2>
      <p className="note">
        No work orders exist yet, and none are created automatically: the
        work-order pipeline (drafts → awaiting confirmation → confirmed → in
        progress → closed, with InsmartFix status sync and structured
        close-out that feeds the learning loop) is part of the live-mode
        integration and is not built yet. In shadow mode nothing executes and
        this product has zero control authority — drafts would only ever be
        proposals an engineer confirms.
      </p>
      <div className="actions">
        <button type="button" onClick={() => void loadLatest()}>
          Reload
        </button>
      </div>
      <ErrorNote message={error} onRetry={loadLatest} />
      {loading && <p className="loading">Loading latest assessment…</p>}
      {!loading && report !== null && (
        <>
          <h3>Constraints future work orders will carry</h3>
          <p className="note">
            From assessment of graph version <strong>v{report.graph_version}</strong> —
            the redundancy conditions any maintenance work order must satisfy
            before starting (RDS S-5.1 pauses orders when a constraint is no
            longer met).
          </p>
          <h4>Single points of failure</h4>
          <table>
            <thead>
              <tr>
                <th>Asset</th>
                <th>Why it is a SPOF</th>
                <th>Risks to service</th>
              </tr>
            </thead>
            <tbody>
              {spofRows.map((row) => (
                <tr key={`${row.service}-${row.asset}`}>
                  <td>
                    <code>{row.asset}</code>
                  </td>
                  <td>{row.reason}</td>
                  <td>
                    <code>{row.service}</code>
                  </td>
                </tr>
              ))}
              {spofRows.length === 0 && (
                <tr>
                  <td colSpan={3}>
                    <span className="empty">No single points of failure in the current assessment.</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <h4>Services with no tolerance beyond the first fault</h4>
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th>First fault</th>
                <th>Margin beyond the first</th>
              </tr>
            </thead>
            <tbody>
              {report.services
                .filter((service) => !service.exposure.first_fault_tolerated)
                .map((service) => (
                  <tr key={service.service_id}>
                    <td>
                      <code>{service.service_id}</code> {service.name}
                    </td>
                    <td>interrupts the service</td>
                    <td>
                      {service.exposure.concurrent_faults_tolerated > 0
                        ? `${service.exposure.concurrent_faults_tolerated} further fault(s)`
                        : 'none'}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p className="note">
            Not available yet (never simulated): draft orders, approval
            workflow, InsmartFix status columns, pause-and-resume banners with
            re-simulation, and structured close-out (finding codes, parts,
            actual MTTR). These arrive with the live-mode InsmartFix
            integration (R2/R3 in the release plan).
          </p>
        </>
      )}
    </section>
  )
}
